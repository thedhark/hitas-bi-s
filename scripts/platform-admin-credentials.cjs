const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT_DIR, '.env');
const PREFERENCES_PATH = path.join(ROOT_DIR, 'backend', 'data', 'ui-preferences.json');
const PLATFORM_SCOPE = '__platform__';
const PLATFORM_AUTH_KEY = 'platformAdminAuth';
const DEFAULT_EMAIL = 'app.super@hitas.app';
const DEFAULT_PASSWORD = 'admin123';
const PASSWORD_HASH_PREFIX = 'scrypt$';

function loadEnvFile() {
  if (!fs.existsSync(ENV_PATH)) return;

  const lines = fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/);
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

function ensurePreferencesFile() {
  const dir = path.dirname(PREFERENCES_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(PREFERENCES_PATH)) {
    fs.writeFileSync(PREFERENCES_PATH, '{}\n', 'utf8');
  }
}

function readPreferences() {
  ensurePreferencesFile();
  try {
    const raw = fs.readFileSync(PREFERENCES_PATH, 'utf8').trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writePreferences(preferences) {
  ensurePreferencesFile();
  fs.writeFileSync(PREFERENCES_PATH, `${JSON.stringify(preferences, null, 2)}\n`, 'utf8');
}

function hashPassword(password) {
  const normalized = String(password || '').trim();
  if (!normalized) return '';
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(normalized, salt, 64).toString('hex');
  return `${PASSWORD_HASH_PREFIX}${salt}$${derivedKey}`;
}

function getPlatformConfig() {
  const isProduction = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
  const email = String(process.env.HITAS_PLATFORM_ADMIN_EMAIL || DEFAULT_EMAIL).trim().toLowerCase();
  const envPassword = String(
    process.env.HITAS_PLATFORM_ADMIN_PASSWORD || (!isProduction ? DEFAULT_PASSWORD : '')
  ).trim();
  const preferences = readPreferences();
  const stored = preferences[PLATFORM_SCOPE] && typeof preferences[PLATFORM_SCOPE] === 'object'
    ? preferences[PLATFORM_SCOPE][PLATFORM_AUTH_KEY]
    : null;

  return {
    isProduction,
    email,
    envPassword,
    stored
  };
}

function showCredentials() {
  const { isProduction, email, envPassword, stored } = getPlatformConfig();

  console.log(`Platform admin email: ${email}`);
  if (stored?.passwordHash) {
    console.log('Password source: saved override in backend/data/ui-preferences.json');
    console.log('Current password: hidden (hashed only).');
    console.log('Use `npm run platform-admin:reset -- <new-password>` to replace it.');
    return;
  }

  if (envPassword) {
    console.log(`Password source: ${isProduction ? 'environment variable' : 'local development fallback'}`);
    console.log(`Current password: ${envPassword}`);
    return;
  }

  console.log('Password source: not configured.');
  console.log('Set HITAS_PLATFORM_ADMIN_PASSWORD in .env or run `npm run platform-admin:reset -- <new-password>`.');
}

function resetCredentials(nextPassword) {
  const normalizedPassword = String(nextPassword || '').trim();
  if (!normalizedPassword) {
    throw new Error('Provide a new password. Example: npm run platform-admin:reset -- MyNewPass123');
  }

  const preferences = readPreferences();
  const platformBucket = preferences[PLATFORM_SCOPE] && typeof preferences[PLATFORM_SCOPE] === 'object'
    ? { ...preferences[PLATFORM_SCOPE] }
    : {};
  const { email } = getPlatformConfig();

  platformBucket[PLATFORM_AUTH_KEY] = {
    email,
    passwordHash: hashPassword(normalizedPassword),
    updatedAt: new Date().toISOString()
  };

  preferences[PLATFORM_SCOPE] = platformBucket;
  writePreferences(preferences);

  console.log(`Platform admin password reset for ${email}.`);
  console.log('The backend will now accept the new password from backend/data/ui-preferences.json.');
}

loadEnvFile();

const command = String(process.argv[2] || 'show').trim().toLowerCase();

try {
  if (command === 'show') {
    showCredentials();
  } else if (command === 'reset') {
    resetCredentials(process.argv[3]);
  } else {
    throw new Error('Unknown command. Use `show` or `reset`.');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
