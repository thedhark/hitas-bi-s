const db = require('../backend/db');

const LEGACY_SINGLETON_KEYS = [
  'currentUser',
  'subscription',
  'hospitalConfig',
  'globalPermissions',
  'staffDocuments',
  'salaryStructures',
  'surgeryTemplateMeta',
  'labTemplateMeta'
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

async function main() {
  if (!db.isDbEnabled()) {
    console.log('Postgres is not configured. Nothing to clean.');
    process.exit(0);
  }

  const execute = process.argv.includes('--execute');
  const legacySingletonResult = await db.query(
    'select key from app_singletons where key = any($1::text[]) order by key',
    [LEGACY_SINGLETON_KEYS]
  );
  const deletedTenantIds = await getDeletedTenantIds();
  const deletedTenantSingletonResult = deletedTenantIds.length
    ? await db.query(
        `select key
           from app_singletons
          where split_part(key, ':', 1) = any($1::text[])
          order by key`,
        [deletedTenantIds]
      )
    : { rows: [] };

  console.log(JSON.stringify({
    execute,
    legacySingletonKeys: legacySingletonResult.rows.map((row) => row.key),
    deletedTenantSingletonKeys: deletedTenantSingletonResult.rows.map((row) => row.key),
    note: 'Deleted-tenant keys are reported only. Legacy unscoped singleton keys are safe to prune.'
  }, null, 2));

  if (!execute || legacySingletonResult.rows.length === 0) {
    return;
  }

  const deleteResult = await db.query(
    'delete from app_singletons where key = any($1::text[]) returning key',
    [legacySingletonResult.rows.map((row) => row.key)]
  );

  console.log(JSON.stringify({
    deletedLegacySingletonKeys: deleteResult.rows.map((row) => row.key),
    deletedCount: deleteResult.rowCount
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
