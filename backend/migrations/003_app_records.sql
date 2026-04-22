create table if not exists app_records (
  collection text not null,
  id text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (collection, id)
);

create index if not exists idx_app_records_collection_updated on app_records (collection, updated_at desc);
create index if not exists idx_app_records_payload_gin on app_records using gin (payload);

create table if not exists app_singletons (
  key text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);
