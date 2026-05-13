# Production Multi-Tenant Architecture

## Decision

Use this production shape for the app:

- Frontend: Firebase Hosting
- API: Cloud Run
- Database: Cloud SQL for PostgreSQL
- Tenant file storage: S3-compatible object storage or Google Cloud Storage through the S3-compatible path
- Secrets: Google Secret Manager or Cloud Run environment variables

This is the target architecture for real multi-tenant production.

## Why this shape

- Firebase Hosting is the right place for the Vite frontend and CDN delivery.
- Cloud Run is the right place for the Node backend and `/api` routes.
- Cloud SQL gives the app a durable relational store for tenant-scoped records.
- Object storage is required for tenant documents, logos, and avatars when running more than one backend instance.

## Request flow

1. User opens the app on Firebase Hosting.
2. Firebase Hosting serves the frontend from `dist`.
3. Requests to `/api/**` are rewritten to Cloud Run.
4. Cloud Run handles auth, tenant checks, module permissions, and API writes.
5. Cloud Run reads and writes tenant data in Cloud SQL.
6. Cloud Run reads and writes tenant files through the storage adapter.

## Tenant model

### Tenant boundary

- Every tenant-scoped collection must carry `tenantId`.
- Global platform state stays outside tenant scope.
- Tenant-scoped singleton settings must be stored by `(tenant_id, key)`.

### Tenant lifecycle

- `active`: tenant can sign in and use the app
- `suspended`: tenant sign-in and access must be blocked
- `deleted`: tenant sign-in must be blocked, sessions revoked, and tenant files removed

### User classes

- Platform admin
- Tenant admin
- Tenant staff user

## What is already in the codebase

### Multi-tenant app logic

- Tenant-scoped collections and singleton keys exist in [backend/tenant-scope.js](/C:/Users/DharK/Desktop/FINAL%20HITAS/backend/tenant-scope.js:1)
- Tenant-aware request handling, session logic, tenant lifecycle checks, and per-tenant bootstrap behavior exist in [backend/server.js](/C:/Users/DharK/Desktop/FINAL%20HITAS/backend/server.js:1)
- Tenant-aware database access exists in [backend/db.js](/C:/Users/DharK/Desktop/FINAL%20HITAS/backend/db.js:1)
- Tenant isolation regression coverage exists in [tests/tenant-isolation.spec.ts](/C:/Users/DharK/Desktop/FINAL%20HITAS/tests/tenant-isolation.spec.ts:1)

### Production hardening already added

- Production startup fails if Postgres is missing
- Migrations run on production server startup
- `/api/health` fails if database or migrations are not ready
- Local file storage is blocked in production unless explicitly allowed
- Storage is now adapter-based through [backend/file-storage.js](/C:/Users/DharK/Desktop/FINAL%20HITAS/backend/file-storage.js:1)

## Current readiness level

### Level 1: App logic ready

Status: yes

- Tenant scoping is implemented in the app layer.
- Tenant lifecycle behavior is implemented.
- Session revocation and tenant blocking are implemented.

### Level 2: Production code ready

Status: mostly yes

- Database startup checks exist.
- Migration enforcement exists.
- Health checks exist.
- Storage abstraction exists.

Open code-side risk:

- The app still keeps JSON-state compatibility paths for non-production and fallback workflows in [backend/server.js](/C:/Users/DharK/Desktop/FINAL%20HITAS/backend/server.js:604). Production must always run with Postgres.

### Level 3: Cloud deployment ready

Status: partially ready

- The app can be deployed to Cloud Run.
- Firebase Hosting can sit in front of it.
- Repo-side Firebase Hosting config is now included in [firebase.json](/C:/Users/DharK/Desktop/FINAL%20HITAS/firebase.json:1).

Still required outside code:

- Real Firebase project
- Real Cloud Run service
- Real Cloud SQL instance
- Real storage bucket and credentials

### Level 4: Enterprise multi-tenant ready

Status: not fully proven yet

Still required:

- Live backup and restore validation
- Monitoring and alerting
- Error reporting
- Load and concurrency testing
- Production storage verification
- Production disaster recovery process

## Required production configuration

### Firebase Hosting

- Host the frontend from `dist`
- Rewrite `/api/**` to Cloud Run
- Add custom domain on Hosting, not direct Cloud Run domain mapping

### Cloud Run

- Use the repository `Dockerfile`
- Set `NODE_ENV=production`
- Set `HITAS_DATABASE_URL`
- Set `HITAS_ENABLE_DEMO_ADMIN=false`
- Keep `HITAS_ALLOW_PRODUCTION_DEMO_ADMIN=false`
- Set `HITAS_PLATFORM_ADMIN_PASSWORD` to a strong secret
- Set storage driver and credentials

### Cloud SQL

- PostgreSQL only
- Same region as Cloud Run
- Backups enabled
- Point-in-time recovery enabled if available on your plan

### Storage

Preferred:

- `HITAS_FILE_STORAGE_DRIVER=s3`

Required envs:

- `HITAS_FILE_STORAGE_BUCKET`
- `HITAS_FILE_STORAGE_REGION`
- `HITAS_FILE_STORAGE_ACCESS_KEY_ID`
- `HITAS_FILE_STORAGE_SECRET_ACCESS_KEY`

Optional:

- `HITAS_FILE_STORAGE_ENDPOINT`
- `HITAS_FILE_STORAGE_FORCE_PATH_STYLE`

## Non-negotiable production rules

1. Do not run production without Postgres.
2. Do not run multi-instance production on local disk file storage.
3. Do not enable demo admin in production.
4. If you intentionally run a public demo environment, require a second explicit production acknowledgment and non-default demo credentials.
5. Do not trust a deployment until `/api/health` returns `200` with no pending migrations.
6. Do not go live without verifying tenant creation, tenant isolation, file upload, tenant suspension, and tenant deletion flows.

## Go-live test matrix

Run these before declaring production ready:

1. Platform admin login works.
2. Tenant A can be created.
3. Tenant B can be created.
4. Tenant A admin can log in.
5. Tenant B admin can log in.
6. Tenant A patient does not appear in tenant B.
7. Tenant A invoice does not appear in tenant B.
8. Tenant A staff files do not appear in tenant B.
9. Tenant A hospital branding does not appear in tenant B.
10. Suspended tenant cannot access `/api/bootstrap`.
11. Deleted tenant loses sessions and tenant files.
12. `/api/health` reports database and file storage healthy.

## Final answer

### Is the app production-ready in every way for multi-tenant?

No, not in every way yet.

### To which level is it ready today?

- App-level multi-tenant logic: high
- Production code hardening: high
- Cloud deployment proof: medium
- Fully proven enterprise multi-tenant operations: medium

### What still truly remains

Only the live infrastructure proof and operations layer:

- Deploy Firebase Hosting
- Deploy Cloud Run
- Connect Cloud SQL
- Configure object storage
- Run the go-live test matrix
- Enable backups and monitoring

When those are done, this can be called production-ready with a straight face.
