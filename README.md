# AURUS Investor Portal

Secure, production-ready investor onboarding + document + messaging + reporting portal.

## Tech Stack
- **Frontend**: React, Vite, Tailwind CSS, Radix UI, TanStack Query.
- **Backend**: NestJS, Prisma, PostgreSQL, Redis.
- **Infrastructure**: Docker, Docker Compose, MinIO, MailHog.
- **Integrations**: Zoho Sign.

## Quick Start (Local Development)

### Prerequisites
- Node.js (v20+)
- Docker & Docker Compose
- npm or pnpm

### Setup
1. Clone the repo.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start infrastructure:
   ```bash
   docker-compose up -d
   ```
4. Setup Database:
   ```bash
   npm run db:migrate --workspace=api
   npm run db:seed --workspace=api
   ```
5. Run applications:
   ```bash
   npm run dev
   ```

### Local URLs
- **Web App**: http://localhost:5173
- **API**: http://localhost:3000/api/v1
- **API Docs**: http://localhost:3000/api/docs
- **MinIO Console**: http://localhost:9001
- **MailHog**: http://localhost:8025

## Documentation
- [DECISIONS.md](./DECISIONS.md) - Architecture & Design Decisions
- [SECURITY.md](./SECURITY.md) - Security Controls & Threat Model
- [API.md](./API.md) - API Documentation
- [DB_SCHEMA.md](./DB_SCHEMA.md) - Database Schema
- [RUNBOOK.md](./RUNBOOK.md) - Operations & Maintenance
- [WIREFRAMES.md](./WIREFRAMES.md) - UI/UX Flows
