# Buildora — Construction ERP

Monorepo foundation for the Buildora Construction ERP.

## Quick Start

```bash
pnpm install
docker compose up -d
pnpm db:migrate
pnpm test
pnpm dev
```

## Workspace Structure

- `apps/api` — NestJS API, Prisma ORM, raw SQL migrations, Pino logging, OpenAPI.
- `apps/web` — React + Vite + Tailwind CSS + shadcn/ui + TanStack Query & Table + PWA.
- `packages/shared` — Pure TypeScript money (`decimal.js`), date (`Asia/Dhaka`), Zod schemas, and enums (no I/O).
- `packages/config` — Shared TypeScript and Prettier configuration.
- `docs/` — ADRs, accounting specs, workflows, and operational runbooks.
- `ops/` — Operational scripts and infrastructure helpers.
