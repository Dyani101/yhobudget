# YhoBudget architecture

## Responsibility boundaries

```text
Angular UI and signal state
        |
        v
Angular Local Storage adapter ---- browser Storage API
        |
        v
packages/financial-engine
  domain values and exact money
  validated append-only events
  deterministic bitemporal replay
  expected recurrence evaluation
```

The engine package uses TypeScript and the standard language runtime only. It has no Angular, DOM, Local Storage, HTTP, or UI dependency; its dedicated TypeScript configuration excludes browser libraries. The application imports the engine through `@yhobudget/financial-engine`. Persistence is implemented outside the engine behind `FinancialEventStore`.

The current Angular budget snapshot (`BudgetData`) remains as starter-data and compatibility infrastructure. It is not the event model. On first initialization, each snapshot transaction is imported to the event log with a stable `legacy-import:<transactionId>` event ID. The import sorts by valid date and ID for stable sequence assignment. Because the snapshot did not store transaction time, its imported `recordedAt` is the import instant, not an invented historical timestamp. Existing snapshot data is not deleted or rewritten by ledger imports.

## Event model and lifecycle

The first event types are:

- `transaction-posted`: an actual income or expense, positive integer cents, category, description, valid date, and recorded instant.
- `transaction-reversed`: an append-only correction referencing the currently active posting for that transaction and its valid date.

An event draft supplies a stable event ID and canonical UTC `recordedAt`; the event store assigns a contiguous sequence. Reversal and replacement postings can be submitted together with `appendMany`, so a correction is validated and persisted as one batch. The original event is never edited. Event IDs are idempotent on retry only when the retried event content is identical; reusing an ID with different content is rejected.

Event logs are schema-versioned and validated for sequence continuity, unique IDs, valid fields, active-posting constraints, and valid reversal references. The serialized representation uses a canonical event/property order. Event order is the assigned sequence; projections additionally order entries by valid date and sequence.

## Bitemporal model

Events carry two independent times:

- **Valid time** (`effectiveDate`, a validated local calendar date) says when the income or expense applies.
- **Transaction time** (`recordedAt`, a canonical UTC instant with milliseconds) says when the system learned or recorded it.

`replayLedger(eventLog, { validAt, knownAt })` includes events whose valid date is on or before `validAt` and whose recorded instant is on or before `knownAt`. Both cutoffs are inclusive. This supports historical views such as September as known on September 30 and September as understood after a later correction.

A correction is an appended reversal followed by a replacement posting. A query with an earlier `knownAt` sees only the original. A later query sees the original reversed and the replacement included. `diffLedgerProjections` reports balance deltas and transaction-level changes between two views.

## Deterministic replay and projections

Replay is a pure function of the validated event log and query cutoffs. The engine does not generate IDs or timestamps during replay. Callers must supply IDs and transaction times when appending. Canonical date and timestamp formats, contiguous event sequences, stable sort rules, and stable output ordering make serialized results comparable.

The initial projection reports income, expense, net movement, active transaction entries, and category totals. It is a household cash-flow movement view, not a complete balance sheet: accounts, transfers, debt, assets, and liabilities are outside the current model. An incremental projection is also available and is tested against a full replay.

## Exact money and allocation

`MoneyCents` is a branded safe integer. It never uses floating-point decimal arithmetic. Addition and subtraction throw on unsafe integer overflow. Ledger transaction amounts must be positive; net balances may be signed.

`allocateCents` uses integer weights and `BigInt` intermediate products. It floors each proportional share, then distributes remaining cents by descending fractional remainder and stable key order. The returned shares always sum to the original non-negative total; invalid keys, weights, totals, and impossible allocations are rejected.

## Recurrence evaluation

The typed schedule model currently supports weekly, monthly, and annual intervals, optional end dates, skipped dates, and effective-dated amount changes. Monthly and annual occurrences stay anchored to their original day and clamp in shorter months (for example, January 31 → February 28 → March 31). The evaluator returns **expected occurrences** only; it does not append actual ledger events.

Weekend rules, South African payday conventions, public holidays, exceptional-date policies, and recurring-schedule persistence/UI are not implemented. No custom rule language is used.

## Persistence and recovery

The Angular adapter stores the versioned event log in one Local Storage key. The engine itself sees only the `FinancialEventStore` interface. A single-key replacement is atomic under the Web Storage contract: after interruption, the saved value is either the prior complete log or the new complete log. If a write acknowledgement is lost after a successful replacement, retrying the same event IDs is idempotent. Corrupt or unsupported data fails closed and is not overwritten automatically.

Local Storage is origin-local and quota-limited. The adapter assumes a single writer; simultaneous writes from multiple tabs can race because it does not coordinate read-modify-write operations. This design does not provide cross-tab or multi-device synchronization, backups, or repair of externally corrupted data. A future adapter can implement the same engine interface without changing replay logic.

## Testing

`npm test` runs Angular tests and the independent Vitest engine suite. The fixed reference scenarios cover:

- stable serialization and repeatable replay;
- valid-time versus transaction-time views and correction diffs;
- append-only validation and correction batches;
- incremental projection versus full reconstruction;
- integer overflow and allocation reconciliation over a deterministic range of totals;
- month-end, leap-year, weekly, skipped-date, and effective-amount recurrence cases;
- Local Storage failure, retry, and corrupt-log behavior.

`npm run typecheck:engine` typechecks engine source and tests using a configuration without DOM libraries. `npm run build` verifies the Angular client and its engine integration. Prettier is installed; there is no configured linter.

## Milestones

1. **Implemented foundation:** independent engine boundary, posted/reversed events, exact money/allocation, deterministic replay, initial bitemporal queries, initial recurrence evaluator, Angular Local Storage adapter, tests, and docs.
2. **Next:** review this foundation, then define account/category identity and transaction command APIs before adding transaction UI or broader event types.
3. **Later:** add full account/transfer/debt modeling, recurrence calendar adjustments, planned-versus-actual projections, and budgeting/analytics client workflows.
4. **Future infrastructure:** evaluate durable backup/import/export and alternate persistence adapters. Multi-device synchronization and a large household simulator are explicitly out of scope for this phase.
