begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
alter table public.audit_log drop constraint if exists audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check check(action in ('created','viewed','signed','uploaded','payment_notified','paid','payment_settings_updated','email_verified'));
alter table public.audit_log add column if not exists chain_seq bigint, add column if not exists previous_hash text, add column if not exists event_hash text;
create unique index if not exists audit_chain_seq_idx on public.audit_log(deal_id,chain_seq) where chain_seq is not null;
create or replace function public.chain_deal_audit() returns trigger language plpgsql set search_path=pg_catalog,public,extensions as $$
declare last_seq bigint; last_hash text;
begin
 perform pg_advisory_xact_lock(hashtextextended(new.deal_id::text,0));
 select chain_seq,event_hash into last_seq,last_hash from public.audit_log where deal_id=new.deal_id and chain_seq is not null order by chain_seq desc limit 1;
 new.chain_seq:=coalesce(last_seq,0)+1;
 new.previous_hash:=last_hash;
 new.event_hash:=encode(digest(convert_to(jsonb_build_array(new.deal_id,new.id,new.chain_seq,new.previous_hash,new.action,new.actor_email,new.ip_address,extract(epoch from new.created_at),new.evidence)::text,'UTF8'),'sha256'),'hex');
 return new;
end $$;
drop trigger if exists chain_deal_audit_insert on public.audit_log;
create trigger chain_deal_audit_insert before insert on public.audit_log for each row execute function public.chain_deal_audit();
notify pgrst,'reload schema';
commit;
