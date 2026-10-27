# Operations Runbook

## Setup & Initialization
1.  **Dependencies**: `npm install`
2.  **Infrastructure**: `docker-compose up -d`
3.  **Database**:
    - `npm run db:migrate --workspace=api`
    - `npm run db:seed --workspace=api`

## Backup & Restore
- **Database**: Use `pg_dump` on the `aurus-postgres` container.
- **Documents**: Backup the `minio_data` volume or sync the S3 bucket.

## Common Operations
- **Reset User Password**: Use the admin dashboard or Prisma Studio.
- **View Audit Logs**: Access http://localhost:5173/admin/audit after logging in as ADMIN.
- **Check Emails**: View sent notifications at http://localhost:8025 (MailHog).
