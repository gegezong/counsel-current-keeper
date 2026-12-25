create table public.app_settings (
  id int primary key default 1 check (id = 1),
  lawyer_name text not null default '',
  lawyer_emails text[] not null default '{}',
  lawyer_aliases text[] not null default '{}',
  internal_domains text[] not null default '{}',
  sync_cursor timestamptz not null default now(),
  last_synced_at timestamptz,
  last_sync_error text,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (1);

create sequence public.case_seq;

create table public.cases (
  id uuid primary key default gen_random_uuid(),
  case_no text not null unique default ('FW-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.case_seq')::text, 4, '0')),
  subject text not null default '',
  requester_name text not null default '',
  requester_email text not null default '',
  category text not null default '其他',
  summary text not null default '',
  status text not null default '待发律师',
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now()
);
create index cases_last_activity_idx on public.cases (last_activity_at desc);

create table public.mails (
  id uuid primary key default gen_random_uuid(),
  case_id uuid references public.cases(id) on delete set null,
  kind text not null check (kind in ('employee_request', 'lawyer_reply')),
  source_message_id text not null unique,
  conversation_id text,
  from_name text not null default '',
  from_email text not null,
  received_at timestamptz not null,
  subject text not null default '',
  body_text text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  ai_summary text not null default '',
  ai_note text not null default '',
  forward_to text[] not null default '{}',
  forward_subject text not null default '',
  forward_body text not null default '',
  forward_status text not null default 'pending' check (forward_status in ('pending', 'sending', 'sent', 'skipped')),
  forward_error text,
  forwarded_at timestamptz,
  forwarded_by uuid,
  sent_conversation_id text,
  created_at timestamptz not null default now()
);
create index mails_case_idx on public.mails (case_id);
create index mails_status_idx on public.mails (forward_status, received_at desc);
create index mails_received_idx on public.mails (received_at desc);
create index mails_sent_conv_idx on public.mails (sent_conversation_id);

grant select, insert, update on public.app_settings, public.cases, public.mails to authenticated;
grant all on public.app_settings, public.cases, public.mails to service_role;
grant usage, select on sequence public.case_seq to authenticated, service_role;

alter table public.app_settings enable row level security;
alter table public.cases enable row level security;
alter table public.mails enable row level security;

create policy "Staff read settings" on public.app_settings for select to authenticated using (true);
create policy "Staff update settings" on public.app_settings for update to authenticated using (true) with check (true);
create policy "Staff read cases" on public.cases for select to authenticated using (true);
create policy "Staff insert cases" on public.cases for insert to authenticated with check (true);
create policy "Staff update cases" on public.cases for update to authenticated using (true) with check (true);
create policy "Staff read mails" on public.mails for select to authenticated using (true);
create policy "Staff insert mails" on public.mails for insert to authenticated with check (true);
create policy "Staff update mails" on public.mails for update to authenticated using (true) with check (true);