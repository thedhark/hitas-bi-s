const db = require('../backend/db');

const TENANT_TABLES = [
  'invoice_items',
  'invoices',
  'unbilled_charges',
  'pharmacy_orders',
  'lab_orders',
  'appointments',
  'drugs',
  'patients',
  'internal_expenses',
  'audit_logs'
];

async function getDeletedTenantIds() {
  const result = await db.query(
    `select id
       from app_records
      where collection = 'platformTenants'
        and coalesce(payload->>'status', 'active') = 'deleted'
      order by id`
  );
  return result.rows.map((row) => row.id);
}

async function collectPreview(tenantIds) {
  const preview = {
    deletedTenantIds: tenantIds,
    tables: {},
    appRecords: [],
    appSingletons: [],
    deletedPlatformTenants: []
  };

  for (const table of TENANT_TABLES) {
    const result = await db.query(
      `select tenant_id, count(*)::int as count
         from ${table}
        where tenant_id = any($1::text[])
        group by tenant_id
        order by tenant_id`,
      [tenantIds]
    );
    preview.tables[table] = result.rows;
  }

  const appRecords = await db.query(
    `select collection, tenant_id, count(*)::int as count
       from app_records
      where tenant_id = any($1::text[])
      group by collection, tenant_id
      order by tenant_id, collection`,
    [tenantIds]
  );
  preview.appRecords = appRecords.rows;

  const appSingletons = await db.query(
    `select split_part(key, ':', 1) as tenant_id, count(*)::int as count
       from app_singletons
      where split_part(key, ':', 1) = any($1::text[])
      group by split_part(key, ':', 1)
      order by split_part(key, ':', 1)`,
    [tenantIds]
  );
  preview.appSingletons = appSingletons.rows;

  const platformTenants = await db.query(
    `select id, payload->>'name' as name
       from app_records
      where collection = 'platformTenants'
        and id = any($1::text[])
      order by id`,
    [tenantIds]
  );
  preview.deletedPlatformTenants = platformTenants.rows;

  return preview;
}

async function main() {
  if (!db.isDbEnabled()) {
    console.log('Postgres is not configured. Nothing to prune.');
    process.exit(0);
  }

  const execute = process.argv.includes('--execute');
  const tenantIds = await getDeletedTenantIds();
  const preview = await collectPreview(tenantIds);
  console.log(JSON.stringify({ execute, ...preview }, null, 2));

  if (!execute || !tenantIds.length) {
    return;
  }

  const deleted = { tables: {}, appRecords: 0, appSingletons: 0, platformTenants: 0 };

  for (const table of TENANT_TABLES) {
    const result = await db.query(
      `delete from ${table}
        where tenant_id = any($1::text[])`,
      [tenantIds]
    );
    deleted.tables[table] = result.rowCount;
  }

  const appRecordsResult = await db.query(
    `delete from app_records
      where tenant_id = any($1::text[])
         or (collection = 'platformTenants' and id = any($1::text[]))`,
    [tenantIds]
  );
  deleted.appRecords = appRecordsResult.rowCount;

  const appSingletonsResult = await db.query(
    `delete from app_singletons
      where split_part(key, ':', 1) = any($1::text[])`,
    [tenantIds]
  );
  deleted.appSingletons = appSingletonsResult.rowCount;

  deleted.platformTenants = preview.deletedPlatformTenants.length;

  console.log(JSON.stringify({ deleted }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
