create table public.staff_accounts (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (username = lower(username)),
  display_name text not null default '',
  password_hash text not null,
  session_version int not null default 1,
  must_change_password boolean not null default false,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
revoke all on public.staff_accounts from anon, authenticated;
grant all on public.staff_accounts to service_role;
alter table public.staff_accounts enable row level security;

create table public.sign_in_attempts (
  key text primary key,
  attempts int not null,
  window_start timestamptz not null default now()
);
alter table public.sign_in_attempts enable row level security;
revoke all on public.sign_in_attempts from anon, authenticated;
grant all on public.sign_in_attempts to service_role;

create function public.take_sign_in_attempt(_key text, _limit int, _window interval)
returns boolean
language sql
set search_path = ''
as $$
  insert into public.sign_in_attempts as a (key, attempts) values (_key, 1)
  on conflict (key) do update set
    attempts = case when a.window_start < now() - _window then 1 else a.attempts + 1 end,
    window_start = case when a.window_start < now() - _window then now() else a.window_start end
  returning a.attempts <= _limit;
$$;
revoke execute on function public.take_sign_in_attempt from public, anon, authenticated;
grant execute on function public.take_sign_in_attempt to service_role;

create function public.return_sign_in_attempt(_key text)
returns void
language sql
set search_path = ''
as $$
  update public.sign_in_attempts set attempts = greatest(attempts - 1, 0) where key = _key;
$$;
revoke execute on function public.return_sign_in_attempt from public, anon, authenticated;
grant execute on function public.return_sign_in_attempt to service_role;

do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies
           where schemaname = 'public' and tablename in ('mails','cases','lawyers','app_settings','staff_members')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

revoke all on public.mails, public.cases, public.lawyers, public.app_settings from anon, authenticated;
grant all on public.mails, public.cases, public.lawyers, public.app_settings to service_role;

comment on table public.staff_members is 'DEPRECATED: replaced by staff_accounts (local username/password sign-in)';