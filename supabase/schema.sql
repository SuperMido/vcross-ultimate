-- VCross Ultimate — simplified schema (no Supabase Auth).
-- Username + bcrypt password live in public.profiles. Login is an RPC.
-- RLS is OFF — anyone with the anon key has full access. This app is internal/trusted.
--
-- Run in the Supabase SQL Editor. Safe to re-run: drops + recreates everything.

create extension if not exists pgcrypto;

-- ============================================================
-- Tear down old tables/functions (whether from prior run or auth-based v1)
-- ============================================================
drop trigger  if exists ultimate_events_ready_at on public.ultimate_events;
drop function if exists public.set_ultimate_ready_at()      cascade;
drop function if exists public.is_admin()                   cascade;
drop function if exists public.is_party_member(uuid)        cascade;
drop function if exists public.login(text, text)            cascade;
drop function if exists public.create_user(text, text, text) cascade;
drop function if exists public.change_password(uuid, text)  cascade;

drop table if exists public.ultimate_events cascade;
drop table if exists public.party_members   cascade;
drop table if exists public.parties         cascade;
drop table if exists public.profiles        cascade;

-- ============================================================
-- Profiles (own auth — no link to auth.users)
-- ============================================================
create table public.profiles (
  id                    uuid primary key default gen_random_uuid(),
  username              text unique not null,
  password_hash         text not null,
  role                  text not null default 'user' check (role in ('user', 'admin')),
  is_active             boolean not null default true,
  must_change_password  boolean not null default false,
  created_at            timestamptz not null default now()
);

-- ============================================================
-- Parties / members / events
-- ============================================================
create table public.parties (
  id                uuid primary key default gen_random_uuid(),
  code              text unique not null,
  name              text,
  created_by        uuid not null references public.profiles(id) on delete cascade,
  cooldown_seconds  int  not null default 120 check (cooldown_seconds > 0),
  default_hotkey    text not null default 'Z',
  detection_active  boolean not null default false,
  created_at        timestamptz not null default now()
);

create table public.party_members (
  id                 uuid primary key default gen_random_uuid(),
  party_id           uuid not null references public.parties(id) on delete cascade,
  user_id            uuid not null references public.profiles(id) on delete cascade,
  position           int check (position is null or position between 1 and 20),
  hotkey             text not null default 'Z',
  detection_enabled  boolean not null default false,
  joined_at          timestamptz not null default now(),
  unique (party_id, user_id),
  unique (party_id, position) deferrable initially deferred
);

create table public.ultimate_events (
  id          uuid primary key default gen_random_uuid(),
  party_id    uuid not null references public.parties(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  position    int,
  pressed_at  timestamptz not null default now(),
  ready_at    timestamptz not null
);

create index ultimate_events_party_pressed_at_idx
  on public.ultimate_events (party_id, pressed_at desc);

-- ============================================================
-- RLS — disabled (trusted-client model)
-- ============================================================
alter table public.profiles        disable row level security;
alter table public.parties         disable row level security;
alter table public.party_members   disable row level security;
alter table public.ultimate_events disable row level security;

-- ============================================================
-- Functions
-- ============================================================

-- login: returns 0 or 1 row (the profile minus password) on success
create or replace function public.login(p_username text, p_password text)
returns table (
  id uuid,
  username text,
  role text,
  is_active boolean,
  must_change_password boolean,
  created_at timestamptz
)
language sql security definer as $$
  select id, username, role, is_active, must_change_password, created_at
  from public.profiles
  where username = lower(p_username)
    and password_hash = crypt(p_password, password_hash)
    and is_active
  limit 1;
$$;

-- create_user: inserts a new profile with hashed password
create or replace function public.create_user(p_username text, p_password text, p_role text default 'user')
returns uuid
language plpgsql security definer as $$
declare new_id uuid;
begin
  if p_username !~ '^[a-z0-9_]{2,32}$' then
    raise exception 'username must be 2-32 chars [a-z0-9_]';
  end if;
  if length(p_password) < 4 then
    raise exception 'password must be at least 4 chars';
  end if;
  if p_role not in ('user','admin') then
    raise exception 'invalid role';
  end if;
  insert into public.profiles (username, password_hash, role, must_change_password)
  values (lower(p_username), crypt(p_password, gen_salt('bf')), p_role, true)
  returning id into new_id;
  return new_id;
end;
$$;

-- change_password: set a new password for a user; clears must_change_password flag
create or replace function public.change_password(p_user_id uuid, p_new_password text)
returns void
language plpgsql security definer as $$
begin
  if length(p_new_password) < 4 then
    raise exception 'password must be at least 4 chars';
  end if;
  update public.profiles
  set password_hash = crypt(p_new_password, gen_salt('bf')),
      must_change_password = false
  where id = p_user_id;
end;
$$;

-- Trigger: stamp ready_at = pressed_at + party.cooldown_seconds
create or replace function public.set_ultimate_ready_at()
returns trigger language plpgsql as $$
declare cd int;
begin
  select cooldown_seconds into cd from public.parties where id = new.party_id;
  new.ready_at := new.pressed_at + make_interval(secs => coalesce(cd, 120));
  return new;
end;
$$;

create trigger ultimate_events_ready_at
  before insert on public.ultimate_events
  for each row execute function public.set_ultimate_ready_at();

-- ============================================================
-- Realtime publication (idempotent)
-- ============================================================
do $$
declare t text;
begin
  foreach t in array array['parties', 'party_members', 'ultimate_events']
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ============================================================
-- Bootstrap admin: username = admin, password = changeme
-- (login once, then change it from the admin dashboard)
-- ============================================================
insert into public.profiles (username, password_hash, role, must_change_password)
values ('admin', crypt('changeme', gen_salt('bf')), 'admin', true)
on conflict (username) do nothing;
