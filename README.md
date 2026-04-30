# Hitas BI

Vite + React frontend with a lightweight Node backend for domain APIs and persistent storage.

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
- `HITAS_DEMO_ADMIN_EMAIL`: Demo admin email when demo admin is enabled.
- `HITAS_DEMO_ADMIN_PASSWORD`: Demo admin password when demo admin is enabled.

## Local development

1. Start the backend with `node backend/server.js`.
2. Start the frontend with `npm run dev`.
3. The Vite dev server proxies `/api` requests to `http://localhost:4000` by default.

## Production notes

- Do not deploy with demo admin enabled unless you intentionally want a public demo environment.
- Replace the JSON file backend with a durable database before using this app for real production data.
- If you deploy the frontend separately from the backend, set `VITE_API_BASE_URL` to the fully qualified API origin.

## Simple single-hospital mode

For a simple deployment, use the default tenant as the only hospital workspace. Keep the tenant fields in the data model, but do not use the platform tenant console for day-to-day work.

- Set `HITAS_ENABLE_DEMO_ADMIN=false` in production.
- Leave `HITAS_PLATFORM_ADMIN_PASSWORD` unset unless you intentionally need platform administration.
- Manage hospital users, departments, billing, labs, beds, pharmacy, and HR from the normal admin screens.

## Google Cloud deployment

This project is ready to run on Google as one Cloud Run service plus Cloud SQL for PostgreSQL:

- Cloud Run serves the Node backend and the built React frontend from `dist`.
- Cloud SQL PostgreSQL stores production data.
- The backend uses Google/Cloud Run's `PORT` automatically.
- API routes stay under `/api`, so the frontend can keep `VITE_API_BASE_URL=/api`.

### Recommended Google setup

1. Create a Cloud SQL PostgreSQL instance and database.
2. Deploy this repository to Cloud Run using the included [Dockerfile](C:/Users/DharK/Desktop/FINAL%20HITAS/Dockerfile).
3. Attach the Cloud SQL instance to the Cloud Run service.
4. Set these Cloud Run environment variables:

- `NODE_ENV=production`
- `HITAS_DATABASE_URL=postgres://USER:PASSWORD@/DATABASE?host=/cloudsql/PROJECT:REGION:INSTANCE`
- `HITAS_DATABASE_SSL=false`
- `HITAS_ENABLE_DEMO_ADMIN=false`
- `HITAS_DEMO_ADMIN_EMAIL` and `HITAS_DEMO_ADMIN_PASSWORD` only if you intentionally want a seeded admin account.

Run migrations before real use:

```sh
npm run db:migrate
```

If you deploy the frontend separately to Firebase Hosting later, set `VITE_API_BASE_URL` during the frontend build to the Cloud Run service URL.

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
3. Set `HITAS_ENABLE_DEMO_ADMIN=false`.
4. Set `HITAS_PLATFORM_ADMIN_PASSWORD` to a real secret only if you need platform admin access.
5. Run `npm run db:migrate`.
6. Run `npm run release:check`.
7. Deploy to Cloud Run.
8. Verify `/api/health` returns `200`.
9. Verify one tenant can log in and load `/api/bootstrap`.
10. Verify platform admin can create, suspend, reactivate, and delete a test tenant.

### Runtime notes for Google Cloud

- Cloud Run is stateless, so tenant files should eventually move to Google Cloud Storage for full production durability across instance replacement.
- The current tenant isolation suite already validates file cleanup and tenant access rules, but it runs against local ephemeral storage in test mode.
- For real hospital usage on Cloud Run, prefer:
  `Cloud Run + Cloud SQL + Secret Manager + Cloud Storage`

## Render deployment

This project is prepared to run as a single Render web service.

### Recommended setup

- Use one Render `Web Service`
- Attach a `Persistent Disk`
- Mount the disk at `/var/data`
- Keep `HITAS_DATA_DIR=/var/data`

The included [render.yaml](C:/Users/DharK/Desktop/FINAL%20HITAS/render.yaml) configures:

- build command: `npm ci && npm run build`
- start command: `npm run server`
- health check: `/api/health`
- persistent data path: `/var/data`

### Important environment variables

- `NODE_ENV=production`
- `HITAS_DATA_DIR=/var/data`
- `HITAS_ENABLE_DEMO_ADMIN=false` for real usage
- `HITAS_DEMO_ADMIN_EMAIL` and `HITAS_DEMO_ADMIN_PASSWORD` only if you intentionally want a seeded admin

### How it works on Render

- Render sets `PORT` automatically
- the backend now serves the built frontend from `dist`
- API requests continue under `/api`
- app data is written to the persistent disk instead of the repo folder

### Notes

- This is suitable for demo, internal use, or small-tenant deployment
- The current backend still uses JSON files, so a database migration is the next step for stronger production reliability
