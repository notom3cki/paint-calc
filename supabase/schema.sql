-- Painting calculator: database, invite-only sign-in and per-painter privacy.
-- Run once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- Then add your own email as the first admin (last line of this file).

-- Who may sign in at all, and who manages the list.
create table if not exists public.invites (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
create table if not exists public.admins (
  email text primary key check (email = lower(email))
);

-- One profile per painter: business name, logo, prices, extra options.
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  biz jsonb not null default '{}'::jsonb,
  logo text not null default '' check (length(logo) < 400000),
  prices jsonb not null default '{}'::jsonb,
  extras jsonb not null default '[]'::jsonb,
  dvat numeric,
  updated_at timestamptz not null default now()
);

-- Saved quotes, private to the painter who made them.
create table if not exists public.quotes (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  no text not null,
  created timestamptz not null default now(),
  client text not null default '',
  site text not null default '',
  total numeric not null default 0,
  net numeric not null default 0,
  area numeric not null default 0,
  state jsonb not null default '{}'::jsonb,
  primary key (user_id, no)
);
create index if not exists quotes_user_created on public.quotes (user_id, created desc);

-- Helpers. security definer so policies can read the lists without exposing them.
create or replace function public.is_invited() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from invites where email = lower(auth.jwt() ->> 'email'))
      or exists (select 1 from admins  where email = lower(auth.jwt() ->> 'email'));
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where email = lower(auth.jwt() ->> 'email'));
$$;

-- Block sign-up (including first Google sign-in) for anyone not invited.
create or replace function public.only_invited_signups() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from invites where email = lower(new.email))
     and not exists (select 1 from admins where email = lower(new.email)) then
    raise exception 'not_invited: % is not on the invite list', new.email;
  end if;
  return new;
end $$;
drop trigger if exists only_invited_signups on auth.users;
create trigger only_invited_signups before insert on auth.users
  for each row execute function public.only_invited_signups();

-- Row level security: each painter reads and writes only their own rows,
-- and only while still invited.
alter table public.profiles enable row level security;
alter table public.quotes   enable row level security;
alter table public.invites  enable row level security;
alter table public.admins   enable row level security;

drop policy if exists own_profile on public.profiles;
create policy own_profile on public.profiles for all to authenticated
  using (user_id = auth.uid() and public.is_invited())
  with check (user_id = auth.uid() and public.is_invited());

drop policy if exists own_quotes on public.quotes;
create policy own_quotes on public.quotes for all to authenticated
  using (user_id = auth.uid() and public.is_invited())
  with check (user_id = auth.uid() and public.is_invited());

drop policy if exists admins_manage_invites on public.invites;
create policy admins_manage_invites on public.invites for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists admins_see_self on public.admins;
create policy admins_see_self on public.admins for select to authenticated
  using (email = lower(auth.jwt() ->> 'email'));

-- ⬇ Put your own Google email here, then run. You become the first admin.
-- insert into public.admins (email) values ('you@example.com') on conflict do nothing;
