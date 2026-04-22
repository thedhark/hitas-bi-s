alter table app_records add column if not exists tenant_id text;

update app_records
set tenant_id = case
  when collection in (
    'admins',
    'staff',
    'wards',
    'operationTheatres',
    'departments',
    'leaveRequests',
    'labResults',
    'pharmacyReturns',
    'purchaseOrders',
    'consultations',
    'surgeries',
    'ledgerTransactions',
    'hospitalAssets',
    'tasks',
    'accessRequests',
    'userInvites',
    'attendance',
    'payrollHistory',
    'systemAlerts',
    'performanceTrendData',
    'tariffMaster',
    'surgeryTemplates',
    'labTemplates',
    'auditLogs'
  ) then coalesce(nullif(payload->>'tenantId', ''), 'TNT-DEFAULT')
  else 'GLOBAL'
end
where tenant_id is null
   or tenant_id = '';

alter table app_records alter column tenant_id set default 'GLOBAL';
alter table app_records alter column tenant_id set not null;
alter table app_records drop constraint if exists app_records_pkey;
alter table app_records add constraint app_records_pkey primary key (tenant_id, collection, id);
create index if not exists idx_app_records_tenant_collection_updated on app_records (tenant_id, collection, updated_at desc);

alter table patients add column if not exists tenant_id text;
update patients set tenant_id = coalesce(nullif(payload->>'tenantId', ''), 'TNT-DEFAULT') where tenant_id is null or tenant_id = '';
alter table patients alter column tenant_id set default 'TNT-DEFAULT';
alter table patients alter column tenant_id set not null;
alter table patients drop constraint if exists patients_pkey;
alter table patients drop constraint if exists patients_uhid_key;
alter table patients add constraint patients_pkey primary key (tenant_id, id);
alter table patients add constraint patients_tenant_uhid_key unique (tenant_id, uhid);
create index if not exists idx_patients_tenant_status on patients (tenant_id, status);
create index if not exists idx_patients_tenant_name on patients (tenant_id, lower(name));

alter table appointments add column if not exists tenant_id text;
update appointments set tenant_id = coalesce(nullif(payload->>'tenantId', ''), 'TNT-DEFAULT') where tenant_id is null or tenant_id = '';
alter table appointments alter column tenant_id set default 'TNT-DEFAULT';
alter table appointments alter column tenant_id set not null;
alter table appointments drop constraint if exists appointments_pkey;
alter table appointments add constraint appointments_pkey primary key (tenant_id, id);
create index if not exists idx_appointments_tenant_date_doctor on appointments (tenant_id, date, doctor);
create index if not exists idx_appointments_tenant_uhid_date on appointments (tenant_id, uhid, date desc);

alter table drugs add column if not exists tenant_id text;
update drugs set tenant_id = coalesce(nullif(payload->>'tenantId', ''), 'TNT-DEFAULT') where tenant_id is null or tenant_id = '';
alter table drugs alter column tenant_id set default 'TNT-DEFAULT';
alter table drugs alter column tenant_id set not null;
alter table drugs drop constraint if exists drugs_pkey;
alter table drugs add constraint drugs_pkey primary key (tenant_id, id);
create index if not exists idx_drugs_tenant_name on drugs (tenant_id, lower(name));
create index if not exists idx_drugs_tenant_stock on drugs (tenant_id, stock);

alter table lab_orders add column if not exists tenant_id text;
update lab_orders set tenant_id = coalesce(nullif(payload->>'tenantId', ''), 'TNT-DEFAULT') where tenant_id is null or tenant_id = '';
alter table lab_orders alter column tenant_id set default 'TNT-DEFAULT';
alter table lab_orders alter column tenant_id set not null;
alter table lab_orders drop constraint if exists lab_orders_pkey;
alter table lab_orders add constraint lab_orders_pkey primary key (tenant_id, id);
create index if not exists idx_lab_orders_tenant_patient_date on lab_orders (tenant_id, patient_uhid, date desc);
create index if not exists idx_lab_orders_tenant_status on lab_orders (tenant_id, status);

alter table pharmacy_orders add column if not exists tenant_id text;
update pharmacy_orders set tenant_id = coalesce(nullif(payload->>'tenantId', ''), 'TNT-DEFAULT') where tenant_id is null or tenant_id = '';
alter table pharmacy_orders alter column tenant_id set default 'TNT-DEFAULT';
alter table pharmacy_orders alter column tenant_id set not null;
alter table pharmacy_orders drop constraint if exists pharmacy_orders_pkey;
alter table pharmacy_orders add constraint pharmacy_orders_pkey primary key (tenant_id, id);
create index if not exists idx_pharmacy_orders_tenant_patient_date on pharmacy_orders (tenant_id, patient_uhid, date desc);
create index if not exists idx_pharmacy_orders_tenant_status on pharmacy_orders (tenant_id, status);

alter table unbilled_charges add column if not exists tenant_id text;
update unbilled_charges set tenant_id = coalesce(nullif(payload->>'tenantId', ''), 'TNT-DEFAULT') where tenant_id is null or tenant_id = '';
alter table unbilled_charges alter column tenant_id set default 'TNT-DEFAULT';
alter table unbilled_charges alter column tenant_id set not null;
alter table unbilled_charges drop constraint if exists unbilled_charges_pkey;
alter table unbilled_charges drop constraint if exists uq_unbilled_charges_patient_source;
alter table unbilled_charges add constraint unbilled_charges_pkey primary key (tenant_id, id);
alter table unbilled_charges add constraint uq_unbilled_charges_patient_source unique (tenant_id, patient_uhid, source_id);
create index if not exists idx_unbilled_charges_tenant_patient_status on unbilled_charges (tenant_id, patient_uhid, status);
create index if not exists idx_unbilled_charges_tenant_source on unbilled_charges (tenant_id, source_type, source_id);

alter table invoices add column if not exists tenant_id text;
update invoices set tenant_id = coalesce(nullif(payload->>'tenantId', ''), 'TNT-DEFAULT') where tenant_id is null or tenant_id = '';
alter table invoices alter column tenant_id set default 'TNT-DEFAULT';
alter table invoices alter column tenant_id set not null;
alter table invoice_items drop constraint if exists invoice_items_invoice_id_fkey;
alter table invoice_items drop constraint if exists invoice_items_invoice_fkey;
alter table invoices drop constraint if exists invoices_pkey;
alter table invoices add constraint invoices_pkey primary key (tenant_id, id);
create index if not exists idx_invoices_tenant_patient_date on invoices (tenant_id, patient_uhid, date desc);
create index if not exists idx_invoices_tenant_status_date on invoices (tenant_id, status, date desc);

alter table invoice_items add column if not exists tenant_id text;
update invoice_items items
set tenant_id = inv.tenant_id
from invoices inv
where items.invoice_id = inv.id
  and (items.tenant_id is null or items.tenant_id = '');

update invoice_items
set tenant_id = 'TNT-DEFAULT'
where tenant_id is null
   or tenant_id = '';

alter table invoice_items alter column tenant_id set default 'TNT-DEFAULT';
alter table invoice_items alter column tenant_id set not null;
alter table invoice_items drop constraint if exists invoice_items_pkey;
alter table invoice_items add constraint invoice_items_pkey primary key (tenant_id, id);
alter table invoice_items add constraint invoice_items_invoice_fkey
  foreign key (tenant_id, invoice_id) references invoices (tenant_id, id) on delete cascade;
create index if not exists idx_invoice_items_tenant_invoice on invoice_items (tenant_id, invoice_id);
create index if not exists idx_invoice_items_tenant_source on invoice_items (tenant_id, source_type, source_id);

alter table internal_expenses add column if not exists tenant_id text;
update internal_expenses set tenant_id = coalesce(nullif(payload->>'tenantId', ''), 'TNT-DEFAULT') where tenant_id is null or tenant_id = '';
alter table internal_expenses alter column tenant_id set default 'TNT-DEFAULT';
alter table internal_expenses alter column tenant_id set not null;
alter table internal_expenses drop constraint if exists internal_expenses_pkey;
alter table internal_expenses add constraint internal_expenses_pkey primary key (tenant_id, id);
create index if not exists idx_internal_expenses_tenant_date on internal_expenses (tenant_id, date desc);
create index if not exists idx_internal_expenses_tenant_category on internal_expenses (tenant_id, category);

alter table audit_logs add column if not exists tenant_id text;
update audit_logs set tenant_id = coalesce(nullif(payload->>'tenantId', ''), 'GLOBAL') where tenant_id is null or tenant_id = '';
alter table audit_logs alter column tenant_id set default 'GLOBAL';
alter table audit_logs alter column tenant_id set not null;
alter table audit_logs drop constraint if exists audit_logs_pkey;
alter table audit_logs add constraint audit_logs_pkey primary key (tenant_id, id);
create index if not exists idx_audit_logs_tenant_timestamp on audit_logs (tenant_id, timestamp desc);
