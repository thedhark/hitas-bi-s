create table if not exists patients (
  id text primary key,
  uhid text not null unique,
  journey_id text,
  name text not null,
  age integer not null default 0,
  gender text,
  phone text not null default '',
  email text,
  status text not null default 'outpatient',
  doctor text,
  ward text,
  bed text,
  admit_date date,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_patients_status on patients (status);
create index if not exists idx_patients_name_trgm_fallback on patients (lower(name));

create table if not exists unbilled_charges (
  id text primary key,
  patient_id text,
  patient_uhid text not null,
  doctor_id text,
  appointment_id text,
  journey_id text,
  department text,
  date date not null default current_date,
  description text not null,
  amount numeric(12,2) not null default 0,
  source_type text not null default 'other',
  source_id text not null,
  status text not null default 'pending',
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_unbilled_charges_patient_source unique (patient_uhid, source_id),
  constraint chk_unbilled_charges_status check (status in ('pending', 'settled')),
  constraint chk_unbilled_charges_source_type check (source_type in ('pharmacy', 'lab', 'consultation', 'room', 'surgery', 'other'))
);

create index if not exists idx_unbilled_charges_patient_status on unbilled_charges (patient_uhid, status);
create index if not exists idx_unbilled_charges_source on unbilled_charges (source_type, source_id);
create index if not exists idx_unbilled_charges_date on unbilled_charges (date desc);

create table if not exists invoices (
  id text primary key,
  patient_uhid text not null,
  journey_id text,
  date date not null default current_date,
  subtotal numeric(12,2) not null default 0,
  tax numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  status text not null default 'draft',
  payment_method text,
  billed_by text,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_invoices_status check (status in ('draft', 'pending', 'settled'))
);

create index if not exists idx_invoices_patient_date on invoices (patient_uhid, date desc);
create index if not exists idx_invoices_status_date on invoices (status, date desc);

create table if not exists invoice_items (
  id text primary key,
  invoice_id text not null references invoices(id) on delete cascade,
  description text not null,
  qty numeric(12,2) not null default 1,
  rate numeric(12,2) not null default 0,
  amount numeric(12,2) not null default 0,
  hsn_sac text,
  source_type text not null default 'other',
  source_id text,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  constraint chk_invoice_items_source_type check (source_type in ('pharmacy', 'lab', 'consultation', 'room', 'surgery', 'other'))
);

create index if not exists idx_invoice_items_invoice on invoice_items (invoice_id);
create index if not exists idx_invoice_items_source on invoice_items (source_type, source_id);

create table if not exists internal_expenses (
  id text primary key,
  date date not null default current_date,
  description text not null,
  amount numeric(12,2) not null,
  category text not null,
  payment_method text,
  status text not null default 'paid',
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_internal_expenses_amount check (amount > 0),
  constraint chk_internal_expenses_status check (status in ('paid', 'pending'))
);

create index if not exists idx_internal_expenses_date on internal_expenses (date desc);
create index if not exists idx_internal_expenses_category on internal_expenses (category);

create table if not exists audit_logs (
  id text primary key,
  timestamp timestamptz not null default now(),
  user_id text not null,
  user_name text not null,
  action text not null,
  module text not null,
  details text not null,
  severity text not null default 'info',
  payload jsonb not null
);

create index if not exists idx_audit_logs_timestamp on audit_logs (timestamp desc);
create index if not exists idx_audit_logs_module on audit_logs (module);
