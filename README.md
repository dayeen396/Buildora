# Buildora — Construction ERP

Monorepo foundation & IAM/RBAC security layer for the Buildora Construction ERP.

## Quick Start

```bash
pnpm install
docker compose up -d
pnpm db:migrate
pnpm db:seed
pnpm test
pnpm dev
```

## Local Dev Seeded Roles (`pnpm db:seed`)

Default dev password: `Buildora@2026!` (override via `SEED_DEFAULT_PASSWORD`; never use in production).

| Role                                      | Email                                                     | MFA Required |
| ----------------------------------------- | --------------------------------------------------------- | ------------ |
| Super Administrator                       | `superadmin@buildora.local`, `superadmin2@buildora.local` | Yes          |
| Owner/MD                                  | `owner@buildora.local`                                    | Yes          |
| Operations Manager                        | `ops@buildora.local`                                      | No           |
| Project Manager                           | `pm@buildora.local`                                       | No           |
| QS                                        | `qs@buildora.local`                                       | No           |
| Site Engineer                             | `site@buildora.local`                                     | No           |
| Supervisor                                | `supervisor@buildora.local`                               | No           |
| Procurement Officer                       | `procurement@buildora.local`                              | No           |
| Storekeeper                               | `store@buildora.local`                                    | No           |
| HR Manager                                | `hr@buildora.local`                                       | No           |
| Accountant                                | `accountant@buildora.local`                               | Yes          |
| Finance Manager                           | `finance@buildora.local`                                  | Yes          |
| Internal Auditor (read-only + Audit Logs) | `auditor@buildora.local`                                  | Yes          |

## Workspace Structure

- `apps/api` — NestJS API, Prisma ORM + scoped tenant extension, raw SQL migrations, Pino logging, OpenAPI, IAM & append-only audit logs.
- `apps/web` — React + Vite + Tailwind CSS + shadcn/ui + TanStack Query & Table + PWA + IAM/MFA/RBAC UI.
- `packages/shared` — Pure TypeScript money (`decimal.js`), date (`Asia/Dhaka`), Tier 1 IAM permission catalogue, Zod schemas, and enums (no I/O).
- `packages/config` — Shared TypeScript and Prettier configuration.
- `docs/` — ADRs, accounting specs, workflows, and operational runbooks.
- `ops/` — Operational scripts (`db-migrate.mjs`, `db-seed.mjs`).
