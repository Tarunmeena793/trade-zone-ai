-- Trades made in a user's own browser, kept as long as the account exists. Each user sees only their own.
-- Supabase: SQL Editor -> New query -> paste everything -> Run (once). Already applied on the live project.
create table if not exists public.user_trades (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null check (length(id) <= 40),
  at timestamptz not null default now(),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 4000),
  primary key (user_id, id)
);
alter table public.user_trades enable row level security;
revoke all on public.user_trades from anon, authenticated;
grant select, insert, update on public.user_trades to authenticated;
create policy "own trades: read" on public.user_trades for select to authenticated using (user_id = (select auth.uid()));
create policy "own trades: add" on public.user_trades for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own trades: change" on public.user_trades for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create or replace function public.user_trades_limit() returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if (select count(*) from public.user_trades where user_id = new.user_id) >= 3000
     and not exists (select 1 from public.user_trades where user_id = new.user_id and id = new.id) then
    raise exception 'trade limit reached';
  end if;
  return new;
end $$;
revoke all on function public.user_trades_limit() from public, anon, authenticated;
create trigger user_trades_limit before insert on public.user_trades for each row execute function public.user_trades_limit();
notify pgrst, 'reload schema';
