-- Supabase: SQL Editor -> New query -> paste everything -> Run. Safe to run again.
create table if not exists public.signals (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  sym text not null, tf text not null, dir text not null,
  entry double precision not null, stop double precision not null, target double precision not null,
  conf int, score int, reason text,
  status text not null default 'open', closed_at timestamptz
);
create table if not exists public.scan_state (k text primary key, v double precision not null default 0);
create index if not exists signals_lookup on public.signals (sym, tf, created_at desc);

-- Visitors may only read the trades. Only the server can write.
alter table public.signals enable row level security;
alter table public.scan_state enable row level security;
revoke all on public.signals, public.scan_state from anon, authenticated;
grant select on public.signals to anon, authenticated;
grant all on public.signals, public.scan_state to service_role;
drop policy if exists "anyone can read trades" on public.signals;
create policy "anyone can read trades" on public.signals for select using (true);
notify pgrst, 'reload schema';
