# ADR-001: Modular Monolith Architecture

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

Buildora is a Construction ERP whose modules (tenders, projects, BOQ, procurement, store, payroll, daily labour sheets, subcontractor bills, client RA bills, payments, cashbook, bank reconciliation, and general ledger) share a single transactional consistency boundary in PostgreSQL. Splitting these into distributed microservices introduces two-phase commit complexity, eventual consistency bugs in financial posting, and heavy operational overhead.

## Decision

1. Build the backend as a **modular monolith** inside `apps/api` using NestJS modules backed by a single PostgreSQL 16+ database.
2. Each business domain lives under `apps/api/src/modules/<module-name>/` and exposes its public surface strictly through `index.ts`.
3. Cross-module imports may ONLY reference another module's `index.ts` (never internal files, repositories, or entities).
4. **Only the `accounting` module may read/write journal tables** (`journal_entries`, `journal_lines`, and related Prisma delegates). All other modules post entries exclusively through the exported `AccountingPostingService`.
5. These boundaries are mechanically enforced in CI and pre-commit hooks using `dependency-cruiser` (`.dependency-cruiser.cjs`).

## Consequences

- Every multi-step business workflow (e.g., GRN acceptance + stock ledger write + accrual journal posting) executes atomically in a single PostgreSQL transaction.
- Strict module boundaries preserve clean domain ownership and prevent accidental coupling or unauthorized ledger writes.
