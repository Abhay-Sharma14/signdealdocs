begin;
alter table public.deal_items add column if not exists signature_image_path text;
create or replace function public.verify_deal_audit_chain(p_deal uuid)
returns text language plpgsql security definer set search_path=pg_catalog,public,extensions as $$
declare e record; n bigint:=0; prev text:=null; expected text;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Unauthorized' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_deal::text,0));
 for e in select * from public.audit_log where deal_id=p_deal and (chain_seq is not null or event_hash is not null or previous_hash is not null) order by chain_seq loop
  n:=n+1;
  expected:=encode(digest(convert_to(jsonb_build_array(e.deal_id,e.id,e.chain_seq,e.previous_hash,e.action,e.actor_email,e.ip_address,extract(epoch from e.created_at),e.evidence)::text,'UTF8'),'sha256'),'hex');
  if e.chain_seq is distinct from n or e.previous_hash is distinct from prev or e.event_hash is distinct from expected then return 'mismatch'; end if;
  prev:=e.event_hash;
 end loop;
 if n=0 then return 'not_recorded'; end if;
 return 'match';
end $$;
revoke all on function public.verify_deal_audit_chain(uuid) from public,anon,authenticated;
grant execute on function public.verify_deal_audit_chain(uuid) to service_role;
notify pgrst,'reload schema';
commit;
