-- Rarity database: paste this whole file into Supabase > SQL Editor and press Run.

create table if not exists public.docs (
  col        text        not null,
  id         text        not null,
  data       jsonb       not null,
  owner      uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (col, id)
);

alter table public.docs enable row level security;
alter table public.docs replica identity full;

-- Everyone signed in can read everything, except other people's private notification state.
drop policy if exists "read" on public.docs;
create policy "read" on public.docs for select to authenticated
  using (col not like 'data/users/%' or owner = auth.uid());

-- You can only write rows you own, a profile only for yourself,
-- and private state only under your own id.
drop policy if exists "insert own" on public.docs;
create policy "insert own" on public.docs for insert to authenticated
  with check (
    owner = auth.uid()
    and (col <> 'profiles' or id = auth.uid()::text)
    and (col not like 'data/users/%' or col = 'data/users/' || auth.uid()::text)
    and (data->>'uid' is null or data->>'uid' = auth.uid()::text)
    and (data->>'from' is null or data->>'from' = auth.uid()::text)
  );

drop policy if exists "update own" on public.docs;
create policy "update own" on public.docs for update to authenticated
  using (owner = auth.uid())
  with check (
    owner = auth.uid()
    and (data->>'uid' is null or data->>'uid' = auth.uid()::text)
    and (data->>'from' is null or data->>'from' = auth.uid()::text)
  );

drop policy if exists "delete own" on public.docs;
create policy "delete own" on public.docs for delete to authenticated
  using (owner = auth.uid());

-- Live updates (new photos, likes and comments appear without reloading).
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;
