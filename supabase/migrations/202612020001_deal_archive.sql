alter table public.deals add column if not exists archived_at timestamptz;
create index if not exists deals_owner_archive_idx on public.deals(user_id, archived_at);
notify pgrst, 'reload schema';
