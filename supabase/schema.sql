-- Painting calculator: database, invite-only sign-in and per-painter privacy.
-- Run once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- Then add your own email as the first admin (last line of this file).
-- Safe to run again on an existing database: it only adds what is missing (this is also the upgrade path).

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

-- Limits: size of the stored documents, text lengths, sane amounts, e-mail format.
-- Every constraint has a fixed name (drop if exists + add) so re-running never fails.
-- "not valid" = enforced for every new or changed row, old rows are not re-checked,
-- so an existing database always migrates. To also check old rows: alter table <t> validate constraint <name>;
alter table public.invites drop constraint if exists invites_email_format;
alter table public.invites add constraint invites_email_format
  check (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') not valid;

alter table public.profiles drop constraint if exists profiles_limits;
alter table public.profiles add constraint profiles_limits check (
  jsonb_typeof(biz) = 'object'    and octet_length(biz::text)    <= 4000
  and jsonb_typeof(prices) = 'object' and octet_length(prices::text) <= 4000
  and jsonb_typeof(extras) = 'array'  and octet_length(extras::text) <= 20000
  and (dvat is null or dvat between 0 and 100)
) not valid;

alter table public.quotes drop constraint if exists quotes_limits;
alter table public.quotes add constraint quotes_limits check (
  char_length(no) between 1 and 40
  and char_length(client) <= 200
  and char_length(site) <= 300
  and total between 0 and 10000000
  and net   between 0 and 10000000
  and area  between 0 and 100000
  and jsonb_typeof(state) = 'object' and octet_length(state::text) <= 100000
) not valid;

-- At most 5000 saved quotes per painter. Re-saving an existing quote (upsert) is always allowed.
create or replace function public.limit_quotes_per_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from quotes where user_id = new.user_id and no = new.no) then
    return new;
  end if;
  if (select count(*) from quotes where user_id = new.user_id) >= 5000 then
    raise exception 'quote_limit: at most 5000 saved quotes per account' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists limit_quotes_per_user on public.quotes;
create trigger limit_quotes_per_user before insert on public.quotes
  for each row execute function public.limit_quotes_per_user();

-- Exact history totals over ALL of the caller's quotes (the app lists them page by page).
-- security invoker: row level security still applies, so it only ever sees your own rows.
create or replace function public.quote_stats(month_start timestamptz)
returns table(cnt bigint, total numeric, month_total numeric)
language sql stable security invoker set search_path = public as $$
  select count(*), coalesce(sum(q.total), 0), coalesce(sum(q.total) filter (where q.created >= month_start), 0)
  from public.quotes q where q.user_id = auth.uid();
$$;
revoke all on function public.quote_stats(timestamptz) from public, anon;
grant execute on function public.quote_stats(timestamptz) to authenticated;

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
