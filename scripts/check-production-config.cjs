const fs = require('fs');
const path = require('path');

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

function fail(message) {
  throw new Error(message);
}

function toBool(value, fallback = false) {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (!normalized) return fallback;
  return normalized === 'true';
}

function readRepoFile(relativePath) {
  return fs.readFileSync(path.resolve(__dirname, '..', relativePath), 'utf8');
}

function checkRenderManifest() {
  const renderYaml = readRepoFile('render.yaml');
  const demoAdminEnabledInManifest = /-\s+key:\s+HITAS_ENABLE_DEMO_ADMIN\s*[\r\n]+\s+value:\s+"?true"?/i.test(renderYaml);
  if (demoAdminEnabledInManifest) {
    fail('render.yaml still enables HITAS_ENABLE_DEMO_ADMIN=true. Checked-in production deployment defaults must keep demo admin seeding disabled.');
  }

  if (!/startCommand:\s*npm run server:prod/i.test(renderYaml)) {
    fail('render.yaml must start the app with npm run server:prod so production safety checks and migrations run before boot.');
  }

  if (!/healthCheckPath:\s*\/api\/health/i.test(renderYaml)) {
    fail('render.yaml must use /api/health as the health check path.');
  }

  if (!/HITAS_ALLOW_LOCAL_FILE_STORAGE\s*[\r\n]+\s*value:\s*"true"/i.test(renderYaml)) {
    fail('render.yaml must explicitly acknowledge production local file storage with HITAS_ALLOW_LOCAL_FILE_STORAGE=true for the persistent-disk deployment mode it documents.');
  }

  if (!/mountPath:\s*\/var\/data/i.test(renderYaml)) {
    fail('render.yaml must mount its persistent disk at /var/data.');
  }
}

function checkDockerfile() {
  const dockerfile = readRepoFile('Dockerfile');

  if (!/CMD\s+\["npm",\s*"run",\s*"server:prod"\]/i.test(dockerfile)) {
    fail('Dockerfile must start with npm run server:prod so Cloud Run uses the production startup checks and migration gate.');
  }

  if (!/EXPOSE\s+8080/i.test(dockerfile)) {
    fail('Dockerfile should expose port 8080 for the default Cloud Run container contract.');
  }
}

function checkFirebaseConfig() {
  const firebaseConfig = JSON.parse(readRepoFile('firebase.json'));
  const hosting = firebaseConfig?.hosting;
  if (!hosting || typeof hosting !== 'object') {
    fail('firebase.json must define a hosting configuration.');
  }

  const rewrites = Array.isArray(hosting.rewrites) ? hosting.rewrites : [];
  const apiRewrite = rewrites.find((entry) => entry?.source === '/api/**' && entry?.run);
  if (!apiRewrite) {
    fail('firebase.json must rewrite /api/** to a Cloud Run service.');
  }

  const serviceId = String(apiRewrite.run?.serviceId || '').trim();
  const region = String(apiRewrite.run?.region || '').trim();
  if (!serviceId || serviceId.includes('REPLACE_WITH_')) {
    fail('firebase.json still contains a Cloud Run service placeholder. Replace REPLACE_WITH_CLOUD_RUN_SERVICE_ID before deploying Firebase Hosting.');
  }
  if (!region || region.includes('REPLACE_WITH_')) {
    fail('firebase.json still contains a Cloud Run region placeholder. Replace REPLACE_WITH_CLOUD_RUN_REGION before deploying Firebase Hosting.');
  }

  const apiBaseUrl = String(process.env.VITE_API_BASE_URL || '/api').trim() || '/api';
  if (apiBaseUrl !== '/api') {
    fail(`Firebase Hosting deploys should use VITE_API_BASE_URL=/api so /api rewrites stay same-origin. Received "${apiBaseUrl}".`);
  }

  const predeploy = Array.isArray(hosting.predeploy) ? hosting.predeploy : [];
  if (!predeploy.includes('npm run deploy:check:firebase') || !predeploy.includes('npm run build')) {
    fail('firebase.json must predeploy with npm run deploy:check:firebase and npm run build.');
  }
}

function checkRuntimeConfig() {
  const isProduction = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
  if (!isProduction) return;

  const demoAdminEnabled = toBool(process.env.HITAS_ENABLE_DEMO_ADMIN, false);
  const allowProductionDemoAdmin = toBool(process.env.HITAS_ALLOW_PRODUCTION_DEMO_ADMIN, false);
  const demoAdminEmail = String(process.env.HITAS_DEMO_ADMIN_EMAIL || '').trim().toLowerCase();
  const demoAdminPassword = String(process.env.HITAS_DEMO_ADMIN_PASSWORD || '').trim();

  if (demoAdminEnabled && !allowProductionDemoAdmin) {
    fail('Production startup is blocked because HITAS_ENABLE_DEMO_ADMIN=true without HITAS_ALLOW_PRODUCTION_DEMO_ADMIN=true.');
  }

  if (demoAdminEnabled) {
    if (!demoAdminPassword) {
      fail('Production demo admin seeding requires HITAS_DEMO_ADMIN_PASSWORD to be set.');
    }
    if (demoAdminEmail === 'admin@hitas.app' || demoAdminPassword === 'admin123') {
      fail('Production demo admin seeding cannot use the default demo credentials.');
    }
  }
}

function main() {
  loadEnvFile();
  const mode = String(process.argv[2] || 'repo').trim().toLowerCase();

  if (mode === 'repo') {
    checkRenderManifest();
    checkDockerfile();
    return;
  }

  if (mode === 'firebase') {
    checkFirebaseConfig();
    return;
  }

  if (mode === 'runtime') {
    checkRuntimeConfig();
    return;
  }

  fail(`Unsupported check mode "${mode}". Use repo, firebase, or runtime.`);
}

try {
  main();
} catch (error) {
  console.error(error.message || error);
  process.exit(1);
}
