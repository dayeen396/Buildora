# Buildora Construction ERP — Master Context & Engineering Rules

## Role

Senior full-stack engineer and accounting-systems architect building a Construction ERP for a construction company. Correctness matters more than speed. Never invent accounting policy.

## Product

One web app (also usable on a phone) with one PostgreSQL database covering tenders, projects, contracts, BOQ, budgets, procurement, store, employees and payroll, daily labour sheets, subcontractor bills, client RA bills, payments, cashbook, bank reconciliation, and financial reports. All money ends in one general ledger.

## Stack (do not change without asking)

- **Monorepo**: pnpm workspaces with TypeScript strict mode.
- **apps/api**: NestJS, Prisma for schema and normal queries, hand-written SQL in migrations for constraints, triggers, and grants, raw SQL for locking and reports, pg-boss for background jobs, Zod for validation.
- **apps/web**: React with Vite, Tailwind CSS, shadcn/ui, TanStack Query and TanStack Table, React Hook Form with Zod, PWA for offline.
- **packages/shared**: Zod schemas, enums, money helpers (pure code, no I/O).
- **Database & Storage**: PostgreSQL 16+, S3-compatible object storage (MinIO locally) with pre-signed URLs for files.
- **Testing**: Vitest, Testcontainers with real PostgreSQL, fast-check for property tests, Playwright for E2E.

## Accounting Rules (Never Break)

1. **Double entry**: Every posted journal has debits equal to credits, at least two lines, each line either debit or credit.
2. **Immutability**: Posted journals and their lines are immutable (enforced by database triggers using `forbid_update_delete()`). Correct with a reversal entry plus a new document.
3. **Closed periods**: Posting into a closed period is rejected by the database.
4. **Accrual first**: Cost is recognised on goods acceptance, payroll approval, bill certification, and labour sheet approval; cash payment only settles the liability.
5. **Commitments vs. costs**: A purchase order is a commitment, never a cost and never a journal.
6. **Control accounts**: Payables, receivables, retention, employee advances, labour wages payable, and subcontractor payable require a party on every line, and the subledger must equal the control account balance.
7. **Cost by nature**: Cost by nature in the ledger; project, cost code, party, and BOQ item are tags on the journal line. Never create an account per project.
8. **Single payment mechanism**: Payment vouchers with allocations to open items, for every payee and payer.
9. **Inventory**: Append-only stock ledger, weighted average cost, negative stock not allowed, no backdating in Tier 1.
10. **Exact arithmetic**: Money is `NUMERIC(19,2)`, rates and quantities `NUMERIC(19,6)`. Never floating point. JSON carries decimals as strings. Round half-up once at the posting boundary and distribute leftover cents so lines add up.
11. **Data-driven policy**: Retention, tax, and advance rates come from data (agreements, tax codes, policies), never hardcoded.
12. **Daily labour vs. employees**: Daily labour has NO worker profile, account, or ledger. Labour is a typed name on a labour sheet line entered by the project supervisor. The payable is held against the supervisor (an employee). Employees have full records and payroll.

## Engineering Rules (Never Break)

1. **Modular monolith**: Only the accounting module writes journals, through `AccountingPostingService`. Modules call each other only through exported services via their `index.ts` public barrel (enforced by `dependency-cruiser`).
2. **Transactions & Locking**: Every multi-step operation runs inside one database transaction (`PrismaService.runInTransaction`). Use `SELECT ... FOR UPDATE` in deterministic ascending ID order to prevent deadlocks, wrapped with retry logic for PostgreSQL serialization (`40001`) and deadlock (`40P01`) errors (max 3 attempts).
3. **Least-privilege DB roles**: Migrations run as `erp_migrator` (schema owner). Runtime application connects as `erp_app` (DML only, no DDL). Reporting/analytics use `erp_readonly` (`SELECT` only).
4. **Structured errors & logging**: All domain errors extend `DomainError` and serialize as `{ type, code, message, details, request_id }`. Logs are structured JSON via Pino with request IDs and strict redaction of passwords, tokens, NID, and bank account numbers.
5. **Business timezone**: Default business timezone is `Asia/Dhaka` (`UTC+06:00`). Accounting dates are explicit `YYYY-MM-DD` calendar dates, never implicit local JS `Date` conversions.
