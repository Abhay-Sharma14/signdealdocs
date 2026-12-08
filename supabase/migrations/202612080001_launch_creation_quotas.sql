-- UTC calendar-month creation quotas. Historical creation counts survive deletion.
begin;
create table if not exists public.plan_creation_usage (
 owner_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('deal','sign')),
 period date not null,
 used bigint not null default 0 check(used>=0),
 primary key(owner_id,kind,period)
);
alter table public.plan_creation_usage enable row level security;
revoke all on public.plan_creation_usage from anon,authenticated;
insert into public.plan_creation_usage(owner_id,kind,period,used)
select user_id,'deal',date_trunc('month',created_at at time zone 'UTC')::date,count(*) from public.deals group by 1,2,3
on conflict do nothing;
insert into public.plan_creation_usage(owner_id,kind,period,used)
select user_id,'deal','0001-01-01'::date,count(*) from public.deals group by 1
on conflict do nothing;
insert into public.plan_creation_usage(owner_id,kind,period,used)
select owner_id,'sign',date_trunc('month',created_at at time zone 'UTC')::date,count(*) from public.signature_requests group by 1,2,3
on conflict do nothing;
create or replace function public.enforce_creation_quota()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare uid uuid; k text; p text; lim integer; month_start date; n bigint;
begin
 if tg_table_name='deals' then uid:=new.user_id; k:='deal'; else uid:=new.owner_id; k:='sign'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,1));
 select coalesce((select plan from public.billing_profiles where user_id=uid),'starter') into p;
 month_start:=date_trunc('month',now() at time zone 'UTC')::date;
 lim:=case when k='deal' then case p when 'agency' then 100 when 'pro' then 30 else 3 end else case p when 'agency' then 300 when 'pro' then 100 else 5 end end;
 select coalesce((select used from public.plan_creation_usage where owner_id=uid and kind=k and period=case when k='deal' and p not in ('pro','agency') then '0001-01-01'::date else month_start end),0) into n;
 if n>=lim then raise exception 'Plan creation quota reached' using errcode='P0001'; end if;
 insert into public.plan_creation_usage values(uid,k,month_start,1) on conflict(owner_id,kind,period) do update set used=plan_creation_usage.used+1;
 if k='deal' then insert into public.plan_creation_usage values(uid,k,'0001-01-01'::date,1) on conflict(owner_id,kind,period) do update set used=plan_creation_usage.used+1; end if;
 return new;
end; $$;
drop trigger if exists enforce_starter_deal_limit on public.deals;
-- AFTER INSERT avoids charging unsuccessful unique-key insert attempts.
create trigger enforce_starter_deal_limit after insert on public.deals for each row execute function public.enforce_creation_quota();
drop trigger if exists enforce_signature_quota on public.signature_requests;
create trigger enforce_signature_quota after insert on public.signature_requests for each row execute function public.enforce_creation_quota();
create or replace function public.invite_team_member(p_owner uuid,p_email text,p_role text)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Unauthorized' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,0));
 if not exists(select 1 from public.billing_profiles where user_id=p_owner and plan='agency') then raise exception 'Upgrade required' using errcode='P0001'; end if;
 if p_role not in ('admin','member') then raise exception 'Invalid role' using errcode='22023'; end if;
 if (select count(*) from public.team_members where agency_id=p_owner)>=2 then raise exception 'Team seat limit reached' using errcode='P0001'; end if;
 insert into public.team_members(agency_id,member_email,role) values(p_owner,lower(trim(p_email)),p_role) returning id into v_id;
 return v_id;
end; $$;
notify pgrst,'reload schema';
commit;
