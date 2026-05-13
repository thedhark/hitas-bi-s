const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
const {
  GLOBAL_SCOPE_ID,
  normalizeTenantId,
  isTenantScopedCollection,
  isTenantScopedSingleton
} = require('./tenant-scope');

function loadEnvFile() {
  const envPath = path.resolve(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex <= 0) continue;

    const key = trimmed.slice(0, separatorIndex).trim();
    let value = trimmed.slice(separatorIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvFile();

const DATABASE_URL = String(process.env.HITAS_DATABASE_URL || process.env.DATABASE_URL || '').trim();
const MIGRATIONS_DIR = path.resolve(__dirname, 'migrations');

let pool = DATABASE_URL
  ? new Pool({
      connectionString: DATABASE_URL,
      ssl: String(process.env.HITAS_DATABASE_SSL || '').trim().toLowerCase() === 'true'
        ? { rejectUnauthorized: false }
        : undefined
    })
  : null;

function shouldScopeCollection(collection) {
  return isTenantScopedCollection(collection);
}

function tenantColumnValue(tenantId) {
  return normalizeTenantId(tenantId);
}

function collectionScopeId(collection, tenantId) {
  return shouldScopeCollection(collection) ? tenantColumnValue(tenantId) : GLOBAL_SCOPE_ID;
}

function withTenant(record, tenantId) {
  if (!record || typeof record !== 'object') return record;
  return { ...record, tenantId: normalizeTenantId(tenantId) };
}

function buildTenantColumnFilter(column, tenantId, params) {
  params.push(tenantColumnValue(tenantId));
  return `${column} = $${params.length}`;
}

function buildCollectionScopeFilter(collection, tenantId, params) {
  params.push(collectionScopeId(collection, tenantId));
  return `tenant_id = $${params.length}`;
}

function normalizeSingletonScope(key, tenantId) {
  const rawKey = String(key || '').trim();
  const legacySeparatorIndex = rawKey.indexOf(':');
  if (tenantId === undefined && legacySeparatorIndex > 0) {
    const parsedTenantId = rawKey.slice(0, legacySeparatorIndex);
    const parsedKey = rawKey.slice(legacySeparatorIndex + 1);
    if (isTenantScopedSingleton(parsedKey)) {
      return {
        key: parsedKey,
        tenantId: tenantColumnValue(parsedTenantId),
        legacyKey: rawKey,
        scoped: true
      };
    }
  }

  return {
    key: rawKey,
    tenantId: isTenantScopedSingleton(rawKey) ? tenantColumnValue(tenantId) : GLOBAL_SCOPE_ID,
    legacyKey: rawKey,
    scoped: isTenantScopedSingleton(rawKey)
  };
}

function isDbEnabled() {
  return Boolean(pool);
}

function isProductionRuntime() {
  return String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
}

function getExpectedMigrationFiles() {
  if (!fs.existsSync(MIGRATIONS_DIR)) return [];
  return fs.readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();
}

function getDatabaseMode() {
  if (isDbEnabled()) return 'postgres';
  return isProductionRuntime() ? 'unconfigured' : 'json';
}

function assertProductionDatabaseConfigured() {
  if (!isProductionRuntime()) return;
  if (!DATABASE_URL || !pool) {
    throw new Error('Production requires HITAS_DATABASE_URL and a working Postgres connection.');
  }
}

function __setPoolForTests(nextPool) {
  pool = nextPool;
}

function nullableTimestamp(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

async function query(text, params = []) {
  if (!pool) {
    throw new Error('Postgres is not configured. Set HITAS_DATABASE_URL.');
  }
  return pool.query(text, params);
}

async function ping() {
  await query('select 1');
  return true;
}

async function ensureSchemaMigrationsTable() {
  await query(`
    create table if not exists schema_migrations (
      filename text primary key,
      applied_at timestamptz not null default now()
    )
  `);
}

async function getAppliedMigrationFiles() {
  await ensureSchemaMigrationsTable();
  const result = await query('select filename from schema_migrations');
  return result.rows.map((row) => String(row.filename || '').trim()).filter(Boolean).sort();
}

async function runMigrations() {
  if (!pool) {
    throw new Error('Postgres is not configured. Set HITAS_DATABASE_URL.');
  }

  const files = getExpectedMigrationFiles();
  await ensureSchemaMigrationsTable();

  for (const file of files) {
    const alreadyApplied = await query('select 1 from schema_migrations where filename = $1', [file]);
    if (alreadyApplied.rowCount > 0) continue;

    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    await transaction(async (client) => {
      await client.query(sql);
      await client.query('insert into schema_migrations (filename) values ($1)', [file]);
    });
  }

  return files;
}

async function getHealthStatus() {
  const status = {
    ok: true,
    mode: getDatabaseMode(),
    databaseConfigured: isDbEnabled(),
    productionRequiresDatabase: isProductionRuntime(),
    migrations: {
      expected: getExpectedMigrationFiles(),
      applied: [],
      pending: []
    }
  };

  if (!isDbEnabled()) {
    status.ok = !isProductionRuntime();
    if (!status.ok) {
      status.error = 'Production database is not configured.';
    }
    return status;
  }

  try {
    await ping();
    const applied = await getAppliedMigrationFiles();
    const expected = status.migrations.expected;
    const pending = expected.filter((file) => !applied.includes(file));
    status.migrations.applied = applied;
    status.migrations.pending = pending;
    if (pending.length > 0) {
      status.ok = false;
      status.error = `Pending migrations: ${pending.join(', ')}`;
    }
    return status;
  } catch (error) {
    status.ok = false;
    status.error = error.message || 'Database health check failed.';
    return status;
  }
}

function payload(row) {
  return row ? row.payload : null;
}

function payloads(result) {
  return result.rows.map(payload);
}

async function listPatients(tenantId) {
  const params = [];
  const sql = `select payload from patients
    where ${buildTenantColumnFilter('tenant_id', tenantId, params)}
    order by created_at desc, id desc`;
  return payloads(await query(sql, params));
}

async function listRecords(collection, tenantId) {
  const params = [collection];
  let sql = `select payload from app_records where collection = $1 and ${buildCollectionScopeFilter(collection, tenantId, params)}`;
  sql += ' order by updated_at desc, id desc';
  return payloads(await query(sql, params));
}

async function upsertRecord(collection, record, tenantId) {
  const recordId = record.id || record.email || record.name;
  if (!recordId) throw new Error(`Cannot save ${collection} record without an id.`);
  const nextRecord = shouldScopeCollection(collection) ? withTenant(record, tenantId) : record;
  const scopeId = collectionScopeId(collection, tenantId);
  const result = await query(
    `insert into app_records (tenant_id, collection, id, payload)
      values ($1, $2, $3, $4::jsonb)
      on conflict (tenant_id, collection, id) do update set
        payload = excluded.payload,
        updated_at = now()
      returning payload`,
    [scopeId, collection, String(recordId), JSON.stringify(nextRecord)]
  );
  return payload(result.rows[0]);
}

async function getRecord(collection, recordId, tenantId) {
  const params = [collection, recordId];
  let sql = `select payload from app_records where collection = $1 and id = $2 and ${buildCollectionScopeFilter(collection, tenantId, params)}`;
  return payload((await query(sql, params)).rows[0]);
}

async function deleteRecord(collection, recordId, tenantId) {
  const params = [collection, recordId];
  let sql = `delete from app_records where collection = $1 and id = $2 and ${buildCollectionScopeFilter(collection, tenantId, params)}`;
  sql += ' returning payload';
  return payload((await query(sql, params)).rows[0]);
}

async function getSingleton(key, tenantId) {
  const scope = normalizeSingletonScope(key, tenantId);
  const scopedResult = await query(
    'select payload from app_singletons where tenant_id = $1 and key = $2',
    [scope.tenantId, scope.key]
  );
  if (scopedResult.rows[0]) {
    return payload(scopedResult.rows[0]);
  }

  if (!scope.scoped) return null;

  const legacyResult = await query('select payload from app_singletons where key = $1', [`${scope.tenantId}:${scope.key}`]);
  if (legacyResult.rows[0]) {
    return payload(legacyResult.rows[0]);
  }

  return null;
}

async function setSingleton(key, value, tenantId) {
  const scope = normalizeSingletonScope(key, tenantId);
  const result = await query(
    `insert into app_singletons (tenant_id, key, payload)
      values ($1, $2, $3::jsonb)
      on conflict (tenant_id, key) do update set payload = excluded.payload, updated_at = now()
      returning payload`,
    [scope.tenantId, scope.key, JSON.stringify(value)]
  );
  return payload(result.rows[0]);
}

async function listAppointments(tenantId) {
  const params = [];
  const sql = `select payload from appointments
    where ${buildTenantColumnFilter('tenant_id', tenantId, params)}
    order by date desc, time desc, created_at desc`;
  return payloads(await query(sql, params));
}

async function upsertAppointment(appointment, tenantId) {
  const nextAppointment = withTenant(appointment, tenantId);
  const result = await query(
    `insert into appointments (
      tenant_id, id, patient_id, uhid, date, time, patient, doctor_staff_id, doctor, type, status, journey_id, payload
    ) values (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb
    )
    on conflict (tenant_id, id) do update set
      patient_id = excluded.patient_id,
      uhid = excluded.uhid,
      date = excluded.date,
      time = excluded.time,
      patient = excluded.patient,
      doctor_staff_id = excluded.doctor_staff_id,
      doctor = excluded.doctor,
      type = excluded.type,
      status = excluded.status,
      journey_id = excluded.journey_id,
      payload = excluded.payload,
      updated_at = now()
    returning payload`,
    [
      tenantColumnValue(tenantId),
      appointment.id,
      appointment.patientId || null,
      appointment.uhid,
      appointment.date,
      appointment.time,
      appointment.patient,
      appointment.doctorStaffId || null,
      appointment.doctor,
      appointment.type || null,
      appointment.status || 'scheduled',
      appointment.journeyId || null,
      JSON.stringify(nextAppointment)
    ]
  );
  return payload(result.rows[0]);
}

async function getAppointmentById(appointmentId, tenantId) {
  const params = [appointmentId];
  const sql = `select payload from appointments where id = $1 and ${buildTenantColumnFilter('tenant_id', tenantId, params)}`;
  return payload((await query(sql, params)).rows[0]);
}

async function deleteAppointment(appointmentId, tenantId) {
  const params = [appointmentId];
  const sql = `delete from appointments where id = $1 and ${buildTenantColumnFilter('tenant_id', tenantId, params)} returning payload`;
  const result = await query(sql, params);
  return payload(result.rows[0]);
}

async function upsertPatient(patient, tenantId) {
  const nextPatient = withTenant(patient, tenantId);
  const result = await query(
    `insert into patients (
      tenant_id, id, uhid, journey_id, name, age, gender, phone, email, status, doctor,
      ward, bed, admit_date, payload
    ) values (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
      $11, $12, $13, $14, $15::jsonb
    )
    on conflict (tenant_id, id) do update set
      uhid = excluded.uhid,
      journey_id = excluded.journey_id,
      name = excluded.name,
      age = excluded.age,
      gender = excluded.gender,
      phone = excluded.phone,
      email = excluded.email,
      status = excluded.status,
      doctor = excluded.doctor,
      ward = excluded.ward,
      bed = excluded.bed,
      admit_date = excluded.admit_date,
      payload = excluded.payload,
      updated_at = now()
    returning payload`,
    [
      tenantColumnValue(tenantId),
      patient.id,
      patient.uhid,
      patient.journeyId || null,
      patient.name,
      Number(patient.age || 0),
      patient.gender || null,
      patient.phone || '',
      patient.email || null,
      patient.status || 'outpatient',
      patient.doctor || null,
      patient.ward || null,
      patient.bed || null,
      patient.admitDate || null,
      JSON.stringify(nextPatient)
    ]
  );
  const savedPatient = payload(result.rows[0]);
  const inpatientStatuses = new Set(['admitted', 'critical', 'ot']);
  const normalizedStatus = String(savedPatient?.status || '').trim().toLowerCase();
  if (inpatientStatuses.has(normalizedStatus)) {
    await query(
      `insert into inpatients (
        tenant_id, patient_id, uhid, name, doctor, ward, bed, admit_date, status, payload
      ) values (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb
      )
      on conflict (tenant_id, patient_id) do update set
        uhid = excluded.uhid,
        name = excluded.name,
        doctor = excluded.doctor,
        ward = excluded.ward,
        bed = excluded.bed,
        admit_date = excluded.admit_date,
        status = excluded.status,
        payload = excluded.payload,
        updated_at = now()`,
      [
        tenantColumnValue(tenantId),
        savedPatient.id,
        savedPatient.uhid,
        savedPatient.name,
        savedPatient.doctor || null,
        savedPatient.ward || null,
        savedPatient.bed || null,
        savedPatient.admitDate || null,
        savedPatient.status || 'admitted',
        JSON.stringify(savedPatient)
      ]
    );
  } else if (savedPatient?.id) {
    await query(
      `delete from inpatients where tenant_id = $1 and patient_id = $2`,
      [tenantColumnValue(tenantId), savedPatient.id]
    );
  }
  return savedPatient;
}

async function getPatientById(patientId, tenantId) {
  const params = [patientId];
  const sql = `select payload from patients where id = $1 and ${buildTenantColumnFilter('tenant_id', tenantId, params)}`;
  return payload((await query(sql, params)).rows[0]);
}

async function getPatientByUhid(uhid, tenantId) {
  const params = [uhid];
  const sql = `select payload from patients where upper(uhid) = upper($1) and ${buildTenantColumnFilter('tenant_id', tenantId, params)}`;
  return payload((await query(sql, params)).rows[0]);
}

async function deletePatient(patientId, tenantId) {
  await query(
    `delete from inpatients where tenant_id = $1 and patient_id = $2`,
    [tenantColumnValue(tenantId), patientId]
  );
  const params = [patientId];
  const sql = `delete from patients where id = $1 and ${buildTenantColumnFilter('tenant_id', tenantId, params)} returning payload`;
  const result = await query(sql, params);
  return payload(result.rows[0]);
}

async function listUnbilledCharges(tenantId) {
  const params = [];
  const sql = `select payload from unbilled_charges
    where ${buildTenantColumnFilter('tenant_id', tenantId, params)}
    order by date desc, created_at desc`;
  return payloads(await query(sql, params));
}

async function listDrugs(tenantId) {
  const params = [];
  const sql = `select payload from drugs
    where ${buildTenantColumnFilter('tenant_id', tenantId, params)}
    order by name asc, created_at desc`;
  return payloads(await query(sql, params));
}

async function upsertDrug(drug, tenantId) {
  const nextDrug = withTenant(drug, tenantId);
  const result = await query(
    `insert into drugs (
      tenant_id, id, name, generic, category, stock, unit, reorder_level, price, incoming_price, expiry, supplier, batch_no, payload
    ) values (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb
    )
    on conflict (tenant_id, id) do update set
      name = excluded.name,
      generic = excluded.generic,
      category = excluded.category,
      stock = excluded.stock,
      unit = excluded.unit,
      reorder_level = excluded.reorder_level,
      price = excluded.price,
      incoming_price = excluded.incoming_price,
      expiry = excluded.expiry,
      supplier = excluded.supplier,
      batch_no = excluded.batch_no,
      payload = excluded.payload,
      updated_at = now()
    returning payload`,
    [
      tenantColumnValue(tenantId),
      drug.id,
      drug.name,
      drug.generic || '',
      drug.category || '',
      Number(drug.stock || 0),
      drug.unit || '',
      Number(drug.reorderLevel || 0),
      Number(drug.price || 0),
      Number(drug.incomingPrice || 0),
      drug.expiry || null,
      drug.supplier || null,
      drug.batchNo || '',
      JSON.stringify(nextDrug)
    ]
  );
  return payload(result.rows[0]);
}

async function getDrugById(drugId, tenantId) {
  const params = [drugId];
  const sql = `select payload from drugs where id = $1 and ${buildTenantColumnFilter('tenant_id', tenantId, params)}`;
  return payload((await query(sql, params)).rows[0]);
}

async function listLabOrders(tenantId) {
  const params = [];
  const sql = `select payload from lab_orders
    where ${buildTenantColumnFilter('tenant_id', tenantId, params)}
    order by date desc, created_at desc`;
  return payloads(await query(sql, params));
}

async function upsertLabOrder(order, tenantId) {
  const nextOrder = withTenant(order, tenantId);
  const result = await query(
    `insert into lab_orders (
      tenant_id, id, patient_id, patient_uhid, doctor_staff_id, doctor_id, appointment_id, journey_id,
      test_name, category, date, ordered_at, urgency, status, price, billing_status, payload
    ) values (
      $1, $2, $3, $4, $5, $6, $7, $8,
      $9, $10, $11, $12, $13, $14, $15, $16, $17::jsonb
    )
    on conflict (tenant_id, id) do update set
      patient_id = excluded.patient_id,
      patient_uhid = excluded.patient_uhid,
      doctor_staff_id = excluded.doctor_staff_id,
      doctor_id = excluded.doctor_id,
      appointment_id = excluded.appointment_id,
      journey_id = excluded.journey_id,
      test_name = excluded.test_name,
      category = excluded.category,
      date = excluded.date,
      ordered_at = excluded.ordered_at,
      urgency = excluded.urgency,
      status = excluded.status,
      price = excluded.price,
      billing_status = excluded.billing_status,
      payload = excluded.payload,
      updated_at = now()
    returning payload`,
    [
      tenantColumnValue(tenantId),
      order.id,
      order.patientId || null,
      order.patientUhid,
      order.doctorStaffId || null,
      order.doctorId || null,
      order.appointmentId || null,
      order.journeyId || null,
      order.testName,
      order.category || 'General',
      order.date,
      nullableTimestamp(order.orderedAt),
      order.urgency || 'routine',
      order.status || 'ordered',
      Number(order.price || 0),
      order.billingStatus || 'pending',
      JSON.stringify(nextOrder)
    ]
  );
  return payload(result.rows[0]);
}

async function getLabOrderById(orderId, tenantId) {
  const params = [orderId];
  const sql = `select payload from lab_orders where id = $1 and ${buildTenantColumnFilter('tenant_id', tenantId, params)}`;
  return payload((await query(sql, params)).rows[0]);
}

async function listPharmacyOrders(tenantId) {
  const params = [];
  const sql = `select payload from pharmacy_orders
    where ${buildTenantColumnFilter('tenant_id', tenantId, params)}
    order by date desc, created_at desc`;
  return payloads(await query(sql, params));
}

async function upsertPharmacyOrder(order, tenantId) {
  const nextOrder = withTenant(order, tenantId);
  const result = await query(
    `insert into pharmacy_orders (
      tenant_id, id, patient_id, patient_uhid, doctor_staff_id, doctor_id, appointment_id, journey_id,
      date, status, billing_status, total_amount, payload
    ) values (
      $1, $2, $3, $4, $5, $6, $7, $8,
      $9, $10, $11, $12, $13::jsonb
    )
    on conflict (tenant_id, id) do update set
      patient_id = excluded.patient_id,
      patient_uhid = excluded.patient_uhid,
      doctor_staff_id = excluded.doctor_staff_id,
      doctor_id = excluded.doctor_id,
      appointment_id = excluded.appointment_id,
      journey_id = excluded.journey_id,
      date = excluded.date,
      status = excluded.status,
      billing_status = excluded.billing_status,
      total_amount = excluded.total_amount,
      payload = excluded.payload,
      updated_at = now()
    returning payload`,
    [
      tenantColumnValue(tenantId),
      order.id,
      order.patientId || null,
      order.patientUhid,
      order.doctorStaffId || null,
      order.doctorId || null,
      order.appointmentId || null,
      order.journeyId || null,
      order.date,
      order.status || 'pending',
      order.billingStatus || 'unbilled',
      Number(order.totalAmount || 0),
      JSON.stringify(nextOrder)
    ]
  );
  return payload(result.rows[0]);
}

async function getPharmacyOrderById(orderId, tenantId) {
  const params = [orderId];
  const sql = `select payload from pharmacy_orders where id = $1 and ${buildTenantColumnFilter('tenant_id', tenantId, params)}`;
  return payload((await query(sql, params)).rows[0]);
}

async function upsertUnbilledCharge(charge, tenantId) {
  const nextCharge = withTenant(charge, tenantId);
  const result = await query(
    `insert into unbilled_charges (
      tenant_id, id, patient_id, patient_uhid, doctor_id, appointment_id, journey_id, department,
      date, description, amount, source_type, source_id, status, payload
    ) values (
      $1, $2, $3, $4, $5, $6, $7, $8,
      $9, $10, $11, $12, $13, $14, $15::jsonb
    )
    on conflict (tenant_id, patient_uhid, source_id) do update set
      patient_id = excluded.patient_id,
      doctor_id = excluded.doctor_id,
      appointment_id = excluded.appointment_id,
      journey_id = excluded.journey_id,
      department = excluded.department,
      date = excluded.date,
      description = excluded.description,
      amount = excluded.amount,
      source_type = excluded.source_type,
      status = excluded.status,
      payload = excluded.payload,
      updated_at = now()
    returning payload`,
    [
      tenantColumnValue(tenantId),
      charge.id,
      charge.patientId || null,
      charge.patientUhid,
      charge.doctorId || null,
      charge.appointmentId || null,
      charge.journeyId || null,
      charge.department || null,
      charge.date,
      charge.description,
      Number(charge.amount || 0),
      charge.sourceType || 'other',
      charge.sourceId,
      charge.status || 'pending',
      JSON.stringify(nextCharge)
    ]
  );
  return payload(result.rows[0]);
}

async function deleteUnbilledCharge(chargeId, tenantId) {
  const params = [chargeId];
  const sql = `delete from unbilled_charges where id = $1 and ${buildTenantColumnFilter('tenant_id', tenantId, params)} returning payload`;
  const result = await query(sql, params);
  return payload(result.rows[0]);
}

async function deleteUnbilledChargesBySource(sourceId, tenantId) {
  const params = [sourceId];
  const sql = `delete from unbilled_charges where source_id = $1 and ${buildTenantColumnFilter('tenant_id', tenantId, params)} returning payload`;
  return payloads(await query(sql, params));
}

async function settleUnbilledCharges(ids, tenantId) {
  if (!ids.length) return [];
  const params = [ids];
  await query(
    `update unbilled_charges
      set status = 'settled',
          payload = jsonb_set(payload, '{status}', '"settled"', true),
          updated_at = now()
      where id = any($1::text[])
        and ${buildTenantColumnFilter('tenant_id', tenantId, params)}`,
    params
  );
  return ids;
}

async function listInvoices(tenantId) {
  const params = [];
  const sql = `select payload from invoices
    where ${buildTenantColumnFilter('tenant_id', tenantId, params)}
    order by date desc, created_at desc`;
  return payloads(await query(sql, params));
}

async function getInvoiceById(invoiceId, tenantId) {
  const params = [invoiceId];
  const sql = `select payload from invoices where id = $1 and ${buildTenantColumnFilter('tenant_id', tenantId, params)}`;
  const result = await query(sql, params);
  return payload(result.rows[0]);
}

async function getTenantUsageCounts(tenantId) {
  const scopedTenantId = tenantColumnValue(tenantId);
  const [patientsResult, invoicesResult, adminsResult] = await Promise.all([
    query('select count(*)::int as count from patients where tenant_id = $1', [scopedTenantId]),
    query('select count(*)::int as count from invoices where tenant_id = $1', [scopedTenantId]),
    query(
      `select count(*)::int as count
        from app_records
        where tenant_id = $1
          and collection = 'admins'
          and coalesce(payload->>'status', 'active') <> 'archived'`,
      [scopedTenantId]
    )
  ]);

  return {
    users: Number(adminsResult.rows[0]?.count || 0),
    patients: Number(patientsResult.rows[0]?.count || 0),
    invoices: Number(invoicesResult.rows[0]?.count || 0)
  };
}

async function createInvoice(invoice, tenantId) {
  const nextInvoice = withTenant(invoice, tenantId);
  return transaction(async (client) => {
    const result = await client.query(
      `insert into invoices (
        tenant_id, id, patient_uhid, journey_id, date, subtotal, tax, discount, total,
        status, payment_method, billed_by, payload
      ) values (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $9, $10, $11, $12, $13::jsonb
      )
      on conflict (tenant_id, id) do update set
        patient_uhid = excluded.patient_uhid,
        journey_id = excluded.journey_id,
        date = excluded.date,
        subtotal = excluded.subtotal,
        tax = excluded.tax,
        discount = excluded.discount,
        total = excluded.total,
        status = excluded.status,
        payment_method = excluded.payment_method,
        billed_by = excluded.billed_by,
        payload = excluded.payload,
        updated_at = now()
      returning payload`,
      [
        tenantColumnValue(tenantId),
        nextInvoice.id,
        nextInvoice.patientUhid,
        nextInvoice.journeyId || null,
        nextInvoice.date,
        Number(nextInvoice.subtotal || 0),
        Number(nextInvoice.tax || 0),
        Number(nextInvoice.discount || 0),
        Number(nextInvoice.total || 0),
        nextInvoice.status || 'draft',
        nextInvoice.paymentMethod || null,
        nextInvoice.billedBy || null,
        JSON.stringify(nextInvoice)
      ]
    );

    const scopedTenantId = tenantColumnValue(tenantId);
    await client.query('delete from invoice_items where tenant_id = $1 and invoice_id = $2', [scopedTenantId, nextInvoice.id]);
    for (const [index, item] of (nextInvoice.items || []).entries()) {
      const itemId = item.id || `${nextInvoice.id}-ITEM-${index + 1}`;
      await client.query(
        `insert into invoice_items (
          tenant_id, id, invoice_id, description, qty, rate, amount, hsn_sac, source_type, source_id, payload
        ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
        [
          scopedTenantId,
          itemId,
          nextInvoice.id,
          item.description,
          Number(item.qty || 1),
          Number(item.rate || item.amount || 0),
          Number(item.amount || 0),
          item.hsnSac || null,
          item.sourceType || 'other',
          item.sourceId || null,
          JSON.stringify({ ...item, id: itemId })
        ]
      );
    }

    return payload(result.rows[0]);
  });
}

function collectInvoiceSourceIds(invoice) {
  return [...new Set((invoice?.items || []).map((item) => String(item?.sourceId || '').trim()).filter(Boolean))];
}

async function reopenLinkedChargesForInvoice(client, invoice, tenantId) {
  const sourceIds = collectInvoiceSourceIds(invoice);
  if (sourceIds.length === 0) return [];

  const scopedTenantId = tenantColumnValue(tenantId);
  const result = await client.query(
    `update unbilled_charges
      set status = 'pending',
          payload = jsonb_set(payload, '{status}', '"pending"', true),
          updated_at = now()
      where tenant_id = $1
        and source_id = any($2::text[])
      returning payload`,
    [scopedTenantId, sourceIds]
  );
  return payloads(result);
}

async function deleteInvoice(invoiceId, tenantId) {
  return transaction(async (client) => {
    const scopedTenantId = tenantColumnValue(tenantId);
    const existingResult = await client.query(
      'select payload from invoices where tenant_id = $1 and id = $2',
      [scopedTenantId, invoiceId]
    );
    const existing = payload(existingResult.rows[0]);
    if (!existing) {
      return { invoice: null, reopenedChargeIds: [] };
    }

    const reopenedCharges = await reopenLinkedChargesForInvoice(client, existing, tenantId);
    await client.query('delete from invoice_items where tenant_id = $1 and invoice_id = $2', [scopedTenantId, invoiceId]);
    const result = await client.query(
      'delete from invoices where tenant_id = $1 and id = $2 returning payload',
      [scopedTenantId, invoiceId]
    );
    return {
      invoice: payload(result.rows[0]) || existing,
      reopenedChargeIds: reopenedCharges.map((charge) => String(charge.id || '')).filter(Boolean)
    };
  });
}

async function audit(action, moduleName, details, actor, tenantId) {
  const scopedTenantId = actor?.isPlatformAdmin ? GLOBAL_SCOPE_ID : tenantColumnValue(tenantId || actor?.tenantId);
  const entry = {
    id: `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    userId: actor?.id || 'SYSTEM',
    userName: actor?.name || 'System',
    action,
    module: moduleName,
    details,
    severity: 'info',
    ...(scopedTenantId !== GLOBAL_SCOPE_ID ? { tenantId: scopedTenantId } : {})
  };
  await query(
    `insert into audit_logs (
      tenant_id, id, timestamp, user_id, user_name, action, module, details, severity, payload
    ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
    on conflict (tenant_id, id) do nothing`,
    [
      scopedTenantId,
      entry.id,
      entry.timestamp,
      entry.userId,
      entry.userName,
      entry.action,
      entry.module,
      entry.details,
      entry.severity,
      JSON.stringify(entry)
    ]
  );
  return entry;
}

async function transaction(callback) {
  if (!pool) {
    throw new Error('Postgres is not configured. Set HITAS_DATABASE_URL.');
  }
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await callback(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  isDbEnabled,
  isProductionRuntime,
  getDatabaseMode,
  assertProductionDatabaseConfigured,
  __setPoolForTests,
  query,
  ping,
  runMigrations,
  getHealthStatus,
  listRecords,
  upsertRecord,
  getRecord,
  deleteRecord,
  getSingleton,
  setSingleton,
  listPatients,
  upsertPatient,
  getPatientById,
  getPatientByUhid,
  deletePatient,
  listAppointments,
  upsertAppointment,
  getAppointmentById,
  deleteAppointment,
  listDrugs,
  upsertDrug,
  getDrugById,
  listLabOrders,
  upsertLabOrder,
  getLabOrderById,
  listPharmacyOrders,
  upsertPharmacyOrder,
  getPharmacyOrderById,
  listUnbilledCharges,
  upsertUnbilledCharge,
  deleteUnbilledCharge,
  deleteUnbilledChargesBySource,
  settleUnbilledCharges,
  listInvoices,
  getInvoiceById,
  getTenantUsageCounts,
  createInvoice,
  deleteInvoice,
  audit
};
