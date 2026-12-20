# ADR-002: Money Representation, Arithmetic, and Rounding

- **Status**: Accepted
- **Date**: 2026-12-21

## Context

IEEE-754 floating-point numbers (`number` in JavaScript/TypeScript) cannot represent base-10 decimals accurately (`0.1 + 0.2 !== 0.3`), causing penny drift, unbalanced double-entry journals, and audit failures in financial software.

## Decision

1. **Database storage**: All monetary amounts use `NUMERIC(19,2)`. Rates, unit prices, percentages, and quantities use `NUMERIC(19,6)`. Never use `REAL`, `DOUBLE PRECISION`, or `FLOAT`.
2. **Wire format (JSON & UI)**: Monetary values and decimal rates are serialized as canonical decimal strings (e.g. `"1234.50"`), never JSON numbers. Frontend inputs (`MoneyInput`) hold and emit strings exclusively.
3. **Arithmetic library**: All application-level money calculations use `decimal.js` via pure helpers in `@buildora/shared`.
4. **Rounding rule**: Round **half-up** (`ROUND_HALF_UP`) to 2 decimal places **once at the posting boundary** via `roundMoney()`.
   - Positive half-way values round away from zero (`0.005 -> 0.01`, `1.005 -> 1.01`).
   - Negative half-way values round symmetrically away from zero (`-0.005 -> -0.01`, `-1.005 -> -1.01`).
5. **Penny distribution**: Whenever a total is split proportionally across lines (allocations, cost distribution, tax splits), use `allocateLargestRemainder(total, weights)` so the rounded parts are guaranteed to sum **exactly** to the rounded total.

## Consequences

- Zero floating-point representation error across backend, API contracts, and frontend forms.
- Property-based tests (`fast-check`) continuously verify exact conservation of cents across random totals and weights.
