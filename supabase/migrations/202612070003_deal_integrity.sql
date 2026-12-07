alter table public.deal_items add column if not exists original_sha256 text, add column if not exists signed_sha256 text, add column if not exists signature_sha256 text;
alter table public.audit_log add column if not exists evidence jsonb;
notify pgrst, 'reload schema';
