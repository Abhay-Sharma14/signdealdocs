-- Server-only OTP state; existing signed records remain unchanged.
create table if not exists public.signature_email_otp (
 request_id uuid primary key references public.signature_requests(id) on delete cascade,
 digest text not null,
 expires_at timestamptz not null,
 sent_at timestamptz not null,
 attempts integer not null default 0,
 verified_at timestamptz
);
alter table public.signature_email_otp enable row level security;
revoke all on public.signature_email_otp from anon, authenticated;
grant select,insert,update,delete on public.signature_email_otp to service_role;
alter table public.signature_requests add column if not exists email_verified_at timestamptz;
notify pgrst, 'reload schema';
