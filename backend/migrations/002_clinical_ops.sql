create table if not exists appointments (
  id text primary key,
  patient_id text,
  uhid text not null,
  date date not null,
  time text not null,
  patient text not null,
  doctor_staff_id text,
  doctor text not null,
  type text,
  status text not null,
  journey_id text,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_appointments_date_doctor on appointments (date, doctor);
create index if not exists idx_appointments_uhid_date on appointments (uhid, date desc);
create index if not exists idx_appointments_status on appointments (status);

create table if not exists drugs (
  id text primary key,
  name text not null,
  generic text not null default '',
  category text not null default '',
  stock numeric(12,2) not null default 0,
  unit text not null default '',
  reorder_level numeric(12,2) not null default 0,
  price numeric(12,2) not null default 0,
  incoming_price numeric(12,2) not null default 0,
  expiry date,
  supplier text,
  batch_no text not null default '',
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_drugs_name on drugs (lower(name));
create index if not exists idx_drugs_stock on drugs (stock);
create index if not exists idx_drugs_category on drugs (category);

create table if not exists lab_orders (
  id text primary key,
  patient_id text,
  patient_uhid text not null,
  doctor_staff_id text,
  doctor_id text,
  appointment_id text,
  journey_id text,
  test_name text not null,
  category text not null default 'General',
  date date not null,
  ordered_at timestamptz,
  urgency text not null default 'routine',
  status text not null default 'ordered',
  price numeric(12,2) not null default 0,
  billing_status text not null default 'pending',
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_lab_orders_patient_date on lab_orders (patient_uhid, date desc);
create index if not exists idx_lab_orders_status on lab_orders (status);
create index if not exists idx_lab_orders_billing_status on lab_orders (billing_status);

create table if not exists pharmacy_orders (
  id text primary key,
  patient_id text,
  patient_uhid text not null,
  doctor_staff_id text,
  doctor_id text,
  appointment_id text,
  journey_id text,
  date date not null,
  status text not null default 'pending',
  billing_status text not null default 'unbilled',
  total_amount numeric(12,2) not null default 0,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_pharmacy_orders_patient_date on pharmacy_orders (patient_uhid, date desc);
create index if not exists idx_pharmacy_orders_status on pharmacy_orders (status);
create index if not exists idx_pharmacy_orders_billing_status on pharmacy_orders (billing_status);
