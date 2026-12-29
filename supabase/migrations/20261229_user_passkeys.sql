-- =====================================================================
-- Duklo — Single Passkey Per User (`public.user_passkeys`)
-- Enforces at most ONE registered passkey per authenticated user across
-- Super Admin (/mai-hi-hun), Sales Partner (/sales), and Store Owners.
-- Run once in Supabase SQL Editor.
-- =====================================================================

-- 1. Create table if it does not exist yet
create table if not exists public.user_passkeys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  role text not null check (role in ('admin', 'reseller', 'owner')),
  credential_id text not null,
  device_label text not null default 'Biometric Passkey',
  backend_mode text not null default 'device_only' check (backend_mode in ('supabase_webauthn', 'device_only')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Deduplicate any existing duplicate rows per user_id (keep newest)
delete from public.user_passkeys a
using public.user_passkeys b
where a.user_id = b.user_id
  and (
    a.created_at < b.created_at
    or (a.created_at = b.created_at and a.id::text < b.id::text)
  );

-- 3. Enforce strict UNIQUE constraint on user_id (idempotent)
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'unique_user_passkey'
      and conrelid = 'public.user_passkeys'::regclass
  ) then
    alter table public.user_passkeys
      add constraint unique_user_passkey unique (user_id);
  end if;
end $$;

-- 4. Keep updated_at fresh on updates
create or replace function public.user_passkeys_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_user_passkeys_updated_at on public.user_passkeys;
create trigger trg_user_passkeys_updated_at
  before update on public.user_passkeys
  for each row execute function public.user_passkeys_set_updated_at();

-- 5. Strict Row Level Security: authenticated users can only manage their OWN row
revoke all on table public.user_passkeys from anon;
grant select, insert, update, delete on table public.user_passkeys to authenticated;
alter table public.user_passkeys enable row level security;

drop policy if exists "Users can view own passkey" on public.user_passkeys;
create policy "Users can view own passkey"
  on public.user_passkeys
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own passkey" on public.user_passkeys;
create policy "Users can insert own passkey"
  on public.user_passkeys
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own passkey" on public.user_passkeys;
create policy "Users can update own passkey"
  on public.user_passkeys
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own passkey" on public.user_passkeys;
create policy "Users can delete own passkey"
  on public.user_passkeys
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 6. Enable Supabase Realtime for instant cross-tab / cross-device sync
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'user_passkeys'
  ) then
    alter publication supabase_realtime add table public.user_passkeys;
  end if;
exception
  when undefined_object then
    null;
end $$;
