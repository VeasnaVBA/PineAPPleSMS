-- PineAPPleSMS Supabase schema
-- Run this once in Supabase SQL Editor before deploying the Supabase-backed branch.

create table if not exists public.app_records (
  workspace_id text not null,
  resource text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint app_records_pkey primary key (workspace_id, resource, id)
);

create index if not exists app_records_workspace_resource_idx
  on public.app_records (workspace_id, resource);

create table if not exists public.app_migrations (
  workspace_id text not null,
  resource text not null,
  completed_at timestamptz not null default now(),
  row_count integer not null default 0,
  constraint app_migrations_pkey primary key (workspace_id, resource)
);

alter table public.app_records enable row level security;
alter table public.app_migrations enable row level security;

revoke all on table public.app_records from anon, authenticated;
revoke all on table public.app_migrations from anon, authenticated;
grant all on table public.app_records to service_role;
grant all on table public.app_migrations to service_role;