# Hitas BI

Vite + React frontend with a lightweight Node backend for domain APIs and persistent storage.

## Production architecture

For the final multi-tenant production target, see [PRODUCTION_MULTI_TENANT_ARCHITECTURE.md](./PRODUCTION_MULTI_TENANT_ARCHITECTURE.md).

## Deployment defaults

- Frontend API calls default to `/api`, so production should serve the frontend and backend behind the same origin or reverse proxy.
- The backend only auto-seeds a demo admin outside production. In production, set explicit admin credentials or create users through your own provisioning flow.

## Environment variables

Copy `.env.example` and set only what you need.

### Frontend

- `VITE_API_BASE_URL`: API base URL. Default is `/api`.

### Backend

- `HITAS_BACKEND_PORT`: Backend port. Default is `4000`.
- `HITAS_ENABLE_DEMO_ADMIN`: Enables backend demo admin seeding. Default is `true` outside production and `false` in production.
- `HITAS_ALLOW_PRODUCTION_DEMO_ADMIN`: Extra production-only acknowledgment. Keep this `false` for normal deploys.
- `HITAS_DEMO_ADMIN_EMAIL`: Demo admin email when demo admin is enabled.
- `HITAS_DEMO_ADMIN_PASSWORD`: Demo admin password when demo admin is enabled.

## Local development

1. Start the app with `npm run dev`.
2. The dev script starts the backend on `http://localhost:4000` and Vite on `http://localhost:3000`.
3. The Vite dev server proxies `/api` requests to the backend by default.

If you need separate terminals, run `npm run server` and `npm run dev:frontend`.

## Production notes

- Do not deploy with demo admin enabled unless you intentionally want a public demo environment.
- Production startup now refuses demo admin seeding unless `HITAS_ALLOW_PRODUCTION_DEMO_ADMIN=true` is also set with non-default demo credentials.
- Replace the JSON file backend with a durable database before using this app for real production data.
- If you deploy the frontend separately from the backend, set `VITE_API_BASE_URL` to the fully qualified API origin.

## Simple single-hospital mode

For a simple deployment, use the default tenant as the only hospital workspace. Keep the tenant fields in the data model, but do not use the platform tenant console for day-to-day work.

- Set `HITAS_ENABLE_DEMO_ADMIN=false` in production.
- Keep `HITAS_ALLOW_PRODUCTION_DEMO_ADMIN=false` unless you intentionally run a public demo environment.
- Leave `HITAS_PLATFORM_ADMIN_PASSWORD` unset unless you intentionally need platform administration.
- Manage hospital users, departments, billing, labs, beds, pharmacy, and HR from the normal admin screens.

## Google Cloud deployment

This project is ready to run on Google as:

- one Cloud Run service that serves the Node backend and the built React frontend from `dist`
- Cloud SQL PostgreSQL stores production data.
- Firebase Hosting can optionally serve the frontend and rewrite `/api/**` to that Cloud Run service.
- The backend uses Google/Cloud Run's `PORT` automatically.
- API routes stay under `/api`, so the frontend can keep `VITE_API_BASE_URL=/api`.
- The Docker image starts with `npm run server:prod`, so production startup checks and migrations run before the server boots.
- Production file uploads cannot use Cloud Run local disk. This repo currently supports `local` and `s3` file storage drivers, so Cloud Run production should use `HITAS_FILE_STORAGE_DRIVER=s3`.

### Recommended Google setup

1. Create a Cloud SQL PostgreSQL instance and database.
2. Provision an object storage bucket that can be used through the app's `s3` storage driver.
3. Deploy this repository to Cloud Run using the included [Dockerfile](./Dockerfile).
4. If you want the frontend on Firebase Hosting, keep `VITE_API_BASE_URL=/api` during the frontend build and configure Hosting to rewrite `/api/**` to Cloud Run.
5. Attach the Cloud SQL instance to the Cloud Run service.
6. Set these Cloud Run environment variables:

- `NODE_ENV=production`
- `HITAS_DATABASE_URL=postgres://USER:PASSWORD@/DATABASE?host=/cloudsql/PROJECT:REGION:INSTANCE`
- `HITAS_DATABASE_SSL=false`
- `HITAS_FILE_STORAGE_DRIVER=s3`
- `HITAS_FILE_STORAGE_BUCKET=...`
- `HITAS_FILE_STORAGE_REGION=...`
- `HITAS_FILE_STORAGE_ACCESS_KEY_ID=...`
- `HITAS_FILE_STORAGE_SECRET_ACCESS_KEY=...`
- Optional for S3-compatible providers: `HITAS_FILE_STORAGE_ENDPOINT=...`
- Optional for S3-compatible providers that require path-style URLs: `HITAS_FILE_STORAGE_FORCE_PATH_STYLE=true`
- `HITAS_ENABLE_DEMO_ADMIN=false`
- `HITAS_ALLOW_PRODUCTION_DEMO_ADMIN=false`
- `HITAS_DEMO_ADMIN_EMAIL` and `HITAS_DEMO_ADMIN_PASSWORD` only if you intentionally want a seeded admin account.
- `HITAS_PLATFORM_ADMIN_PASSWORD` only if you need platform admin access.

Run migrations before real use:

```sh
npm run db:migrate
```

If you deploy the frontend to Firebase Hosting, keep `VITE_API_BASE_URL=/api` during the frontend build so the checked-in Hosting rewrite can proxy API calls to Cloud Run without cross-origin changes.

### Recommended release gate before Cloud Run deploy

Run this from the repository root before each production rollout:

```sh
npm run release:check
```

This currently verifies:

- TypeScript build integrity
- Multi-tenant tenant-isolation regressions
- Tenant lifecycle behavior for `active`, `suspended`, and `deleted`
- Cross-module tenant separation for `patients`, `hr`, `billing`, `labs`, `pharmacy`, and `surgeries`

### Cloud Run production checklist

Use this as the minimum go-live checklist for the current app shape:

1. Set `NODE_ENV=production`.
2. Set `HITAS_DATABASE_URL` to Cloud SQL PostgreSQL.
3. Set `HITAS_FILE_STORAGE_DRIVER=s3` and the required storage credentials.
4. Set `HITAS_ENABLE_DEMO_ADMIN=false`.
5. Keep `HITAS_ALLOW_PRODUCTION_DEMO_ADMIN=false` unless you intentionally want a public demo environment.
6. Set `HITAS_PLATFORM_ADMIN_PASSWORD` to a real secret only if you need platform admin access.
7. Run `npm run db:migrate`.
8. Run `npm run release:check`.
9. Deploy to Cloud Run.
10. If using Firebase Hosting, replace the Cloud Run placeholders in `firebase.json`.
11. Verify `/api/health` returns `200`.
12. Verify one tenant can log in and load `/api/bootstrap`.
13. Verify platform admin can create, suspend, reactivate, and delete a test tenant.

### Runtime notes for Google Cloud

- Cloud Run is stateless, so tenant files cannot rely on local disk.
- The current tenant isolation suite already validates file cleanup and tenant access rules, but it runs against local ephemeral storage in test mode.
- The current repo supports `local` and `s3` file storage drivers. A native Google Cloud Storage driver is not implemented in this repo yet.
- For real hospital usage on Cloud Run today, prefer:
  `Cloud Run + Cloud SQL + Secret Manager + S3-compatible object storage`

## Render deployment

This project is prepared to run as a single Render web service.

### Recommended setup

- Use one Render `Web Service`
- Attach a `Persistent Disk`
- Mount the disk at `/var/data`
- Keep `HITAS_DATA_DIR=/var/data`

The included [render.yaml](./render.yaml) configures:

- build command: `npm ci && npm run build`
- start command: `npm run server:prod`
- health check: `/api/health`
- persistent data path: `/var/data`
- demo admin seeding disabled by default

### Important environment variables

- `NODE_ENV=production`
- `HITAS_DATA_DIR=/var/data`
- `HITAS_FILE_STORAGE_DRIVER=local`
- `HITAS_ALLOW_LOCAL_FILE_STORAGE=true` only when you intentionally run a single-instance deployment with persistent disk
- For object storage deployments, use `HITAS_FILE_STORAGE_DRIVER=s3` plus:
  `HITAS_FILE_STORAGE_BUCKET`, `HITAS_FILE_STORAGE_REGION`, `HITAS_FILE_STORAGE_ACCESS_KEY_ID`, `HITAS_FILE_STORAGE_SECRET_ACCESS_KEY`
- Optional S3-compatible settings:
  `HITAS_FILE_STORAGE_ENDPOINT`, `HITAS_FILE_STORAGE_FORCE_PATH_STYLE=true`
- `HITAS_ENABLE_DEMO_ADMIN=false` for real usage
- `HITAS_ALLOW_PRODUCTION_DEMO_ADMIN=false` for real usage
- `HITAS_DEMO_ADMIN_EMAIL` and `HITAS_DEMO_ADMIN_PASSWORD` only if you intentionally want a seeded admin

### How it works on Render

- Render sets `PORT` automatically
- the backend now serves the built frontend from `dist`
- API requests continue under `/api`
- app data is written to the persistent disk instead of the repo folder
- production startup now fails fast if Postgres is missing or migrations are pending
- production startup also fails unless local file storage is explicitly acknowledged for single-instance mode
- production startup also fails if demo admin seeding is enabled without an extra production-only acknowledgment and non-default credentials
- when `HITAS_FILE_STORAGE_DRIVER=s3`, uploads, logos, avatars, and tenant documents are served through object storage instead of local disk

## Firebase Hosting deployment

The checked-in [firebase.json](./firebase.json) is fail-safe by default:

- It keeps frontend traffic same-origin with `/api` rewrites.
- It requires you to replace `REPLACE_WITH_CLOUD_RUN_SERVICE_ID` and `REPLACE_WITH_CLOUD_RUN_REGION` before a Hosting deploy can succeed.
- `npm run deploy:check:firebase` runs automatically on Firebase Hosting deploys and fails if those placeholders are still present or if `VITE_API_BASE_URL` is not `/api`.

### Minimal external inputs still required

To complete a real Firebase Hosting + Cloud Run production deploy from this repo, you still need to supply only these external values:

- Google Cloud project ID with billing enabled
- Cloud Run service name for this app
- Cloud Run region
- Cloud SQL Postgres instance connection details and database credentials for `HITAS_DATABASE_URL`
- One object storage bucket plus `HITAS_FILE_STORAGE_BUCKET`, `HITAS_FILE_STORAGE_REGION`, `HITAS_FILE_STORAGE_ACCESS_KEY_ID`, and `HITAS_FILE_STORAGE_SECRET_ACCESS_KEY`
- Firebase Hosting site/project selection
- Optional but recommended secrets: `HITAS_PLATFORM_ADMIN_PASSWORD`, `RESEND_API_KEY`, `EMAIL_FROM`, and `APP_URL`

For the checked-in `firebase.json`, the only file edits still required before Hosting deploy are:

- replace `REPLACE_WITH_CLOUD_RUN_SERVICE_ID`
- replace `REPLACE_WITH_CLOUD_RUN_REGION`

### Notes

- This is suitable for demo, internal use, or small-tenant deployment
- The current backend still uses JSON files, so a database migration is the next step for stronger production reliability
- Local file storage is currently single-instance only. For multi-instance or zero-downtime scale-out, move tenant files to object storage.

### File storage modes

- `local`: uses `HITAS_DATA_DIR` and persistent disk. Good for one-instance Render-style deploys.
- `s3`: uses S3-compatible object storage for tenant files. Better for multi-instance production.
