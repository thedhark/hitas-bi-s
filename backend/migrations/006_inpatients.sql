create table if not exists inpatients (
  tenant_id text not null default 'TNT-DEFAULT',
  patient_id text not null,
  uhid text not null,
  name text not null,
  doctor text,
  ward text,
  bed text,
  admit_date date,
  status text not null default 'admitted',
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inpatients_pkey primary key (tenant_id, patient_id)
);

create index if not exists idx_inpatients_tenant_status on inpatients (tenant_id, status);
create index if not exists idx_inpatients_tenant_uhid on inpatients (tenant_id, uhid);
create index if not exists idx_inpatients_tenant_ward_bed on inpatients (tenant_id, ward, bed);

insert into inpatients (
  tenant_id, patient_id, uhid, name, doctor, ward, bed, admit_date, status, payload
)
select
  tenant_id,
  id,
  uhid,
  name,
  doctor,
  ward,
  bed,
  admit_date,
  status,
  payload
from patients
where lower(coalesce(status, '')) in ('admitted', 'critical', 'ot')
on conflict (tenant_id, patient_id) do update set
  uhid = excluded.uhid,
  name = excluded.name,
  doctor = excluded.doctor,
  ward = excluded.ward,
  bed = excluded.bed,
  admit_date = excluded.admit_date,
  status = excluded.status,
  payload = excluded.payload,
  updated_at = now();
