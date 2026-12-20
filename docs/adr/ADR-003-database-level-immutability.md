# ADR-003: Database-Level Immutability and Role Separation

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

Application-level checks alone are insufficient to protect financial ledgers from accidental bugs, ad-hoc ORM updates, or privilege escalation. Accounting records (posted journals, posted journal lines, stock ledger entries) must be tamper-evident and append-only at the database layer.

## Decision

1. **PostgreSQL Role Separation**:
   - `erp_migrator`: Owns the `public` schema, tables, sequences, and functions. Used exclusively to run migrations.
   - `erp_app`: Runtime application role. Granted `USAGE` on schema `public` and DML privileges (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) on application tables via default privileges. Explicitly denied `CREATE`, `DROP`, and `ALTER` privileges on schema/tables, and limited to `SELECT` on `_prisma_migrations`.
   - `erp_readonly`: Read-only reporting and audit role (`USAGE` on schema `public`, `SELECT` on tables).
2. **Append-Only Trigger Function**:
   - Define a reusable PostgreSQL trigger function `public.forbid_update_delete()` in the initial migration.
   - Any `BEFORE UPDATE OR DELETE` trigger attached to append-only tables invokes `forbid_update_delete()`, which unconditionally raises an exception with message `APPEND_ONLY` (`ERRCODE = '55000'`).
3. **Corrections**:
   - Mistakes in posted financial records are never mutated or deleted; they are corrected by posting an explicit reversal journal plus a new document.

## Consequences

- Even a bug or SQL injection in the runtime application cannot alter schema structure, drop tables, or mutate posted append-only ledger rows.
- Integration tests against real PostgreSQL verify both `erp_app` DDL restriction and `forbid_update_delete()` enforcement.
