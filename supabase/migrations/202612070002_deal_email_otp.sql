create table if not exists public.deal_email_otp (
 request_id uuid primary key references public.deals(id) on delete cascade,
 digest text not null, sent_at timestamptz not null, expires_at timestamptz not null,
 attempts integer not null default 0, verified_at timestamptz
);
alter table public.deal_email_otp enable row level security;
revoke all on public.deal_email_otp from anon, authenticated;
grant all on public.deal_email_otp to service_role;
notify pgrst, 'reload schema';
