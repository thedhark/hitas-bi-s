const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

function loadEnvFile() {
  const envPath = path.resolve(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;

  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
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

const databaseUrl = String(process.env.HITAS_DATABASE_URL || process.env.DATABASE_URL || '').trim();

if (!databaseUrl) {
  console.error('Set HITAS_DATABASE_URL before running migrations.');
  process.exit(1);
}

const pool = new Pool({
  connectionString: databaseUrl,
  ssl: String(process.env.HITAS_DATABASE_SSL || '').trim().toLowerCase() === 'true'
    ? { rejectUnauthorized: false }
    : undefined
});

async function main() {
  const migrationsDir = path.resolve(__dirname, '..', 'backend', 'migrations');
  const files = fs.readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  await pool.query(`
    create table if not exists schema_migrations (
      filename text primary key,
      applied_at timestamptz not null default now()
    )
  `);

  for (const file of files) {
    const alreadyApplied = await pool.query('select 1 from schema_migrations where filename = $1', [file]);
    if (alreadyApplied.rowCount > 0) {
      console.log(`skip ${file}`);
      continue;
    }

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await pool.query('begin');
    try {
      await pool.query(sql);
      await pool.query('insert into schema_migrations (filename) values ($1)', [file]);
      await pool.query('commit');
      console.log(`applied ${file}`);
    } catch (error) {
      await pool.query('rollback');
      throw error;
    }
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
