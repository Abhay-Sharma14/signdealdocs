alter table public.agency_settings add column if not exists default_upi_qr text, add column if not exists default_beneficiary text, add column if not exists default_payment_link text, add column if not exists default_wire_instructions text;
notify pgrst, 'reload schema';
