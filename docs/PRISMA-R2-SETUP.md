# Prisma Postgres + Cloudflare R2 setup for VPTI LS

This repository uses the PostgreSQL wire protocol through the existing `pg` driver. Prisma Postgres is a hosted PostgreSQL service; Prisma ORM is not required for this application.

## 1. Create Prisma Postgres

1. Create a PostgreSQL database in Prisma Console.
2. Copy its pooled PostgreSQL connection string.
3. Keep the connection string private. Use TLS (`sslmode=require`); the server normalizes remote PostgreSQL TLS to certificate verification.

## 2. Create a private Cloudflare R2 bucket

1. In Cloudflare Dashboard, open R2 Object Storage and create a bucket (for example `vpti-ls-private`).
2. Keep the bucket private; do not enable public access for confidential LS documents.
3. Create an R2 API token with Object Read & Write permission scoped only to this bucket.
4. Copy the Account ID, Access Key ID, and Secret Access Key once.

## 3. Configure Netlify environment variables

Set these in Site configuration > Environment variables, for the production Functions runtime:

- `DATABASE_URL`: Prisma Postgres pooled connection string.
- `R2_ACCOUNT_ID`: Cloudflare account ID.
- `R2_ACCESS_KEY_ID`: R2 access key ID.
- `R2_SECRET_ACCESS_KEY`: R2 secret access key.
- `R2_BUCKET_NAME`: private bucket name.
- `JWT_SECRET`, `JWT_ISSUER`, `JWT_AUDIENCE`: existing authentication settings.
- `MAX_UPLOAD_MB`: upload limit (default 4 MB).

Never put these values in frontend variables, source code, or Git commits. Redeploy after changing variables.

## 4. Initialize PostgreSQL

From a trusted local machine, configure `DATABASE_URL` in a local, untracked `.env`, then run:

```bash
npm install
npm run db:setup
```

Do not run `npm run db:seed` against production: the demo seed is destructive. The schema creates the existing VPTI LS tables, including attachment metadata.

## 5. Verify

- Open `https://YOUR-SITE.netlify.app/api/health`; expect `{"status":"ok","db":"ok"}`.
- Sign in and upload a small PDF/JPG/PNG to a test LS.
- Download it again and confirm it opens.
- Confirm the R2 bucket remains private.
- Confirm the corresponding `attachments` row exists in PostgreSQL.

## Important migration notes

- Existing attachment rows that point to Netlify Blobs are not automatically copied to R2. Copy their objects before switching the deployment, or keep a separate legacy retrieval path until migration is verified.
- This code keeps the current 4 MB Netlify Function upload limit. R2 storage does not remove the request-size limit imposed by the serverless upload route.
- Back up the old database and verify row counts before changing production `DATABASE_URL`. Do not use the demo seed on real data.
- The application stores object keys and metadata in PostgreSQL; file bytes are stored in R2.
