-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Visitors may only read the trades. Only the server (service_role key) can write.
alter table public.signals enable row level security;
alter table public.scan_state enable row level security;
revoke insert, update, delete, truncate on public.signals from anon, authenticated;
revoke all on public.scan_state from anon, authenticated;
grant select on public.signals to anon, authenticated;
drop policy if exists "anyone can read trades" on public.signals;
create policy "anyone can read trades" on public.signals for select using (true);
