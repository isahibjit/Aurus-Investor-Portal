# Architecture Decisions

## Auth & Security
- **Algorithm**: Argon2id for password hashing.
- **MFA**: Mandatory 2FA for all roles. Supports Email OTP and TOTP.
- **Sessions**: JWT access tokens (short-lived) + Refresh tokens (long-lived, HttpOnly, rotated).
- **RBAC**: Enforced via NestJS Guards and resource-level policies.

## Storage
- **Provider**: AWS S3 compatible (MinIO for local development).
- **Encryption**: AES-256 at rest (S3 managed/server-side).
- **Access**: Signed URLs for downloads with 5-minute TTL.

## Onboarding Workflow
- **State Machine**: Centralized engine in `apps/api` to enforce status transition rules.
- **eSignature**: Zoho Sign webhooks update onboarding status upon signature completion.

## Database
- **PostgreSQL**: Chosen for relational integrity, support for complex status history, and audit logs.
- **Prisma**: Type-safe ORM for rapid development and migrations.
