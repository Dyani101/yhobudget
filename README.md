# YhoBudget

YhoBudget is an offline-first South African household finance project. Its financial engine is a standalone TypeScript library; the Angular application is one client of that library.

## Current implementation

- Validated append-only transaction-posted and transaction-reversed events.
- Deterministic ledger replay with separate valid-time and transaction-time cutoffs.
- Exact integer-cent arithmetic and deterministic largest-remainder allocation.
- Weekly, monthly, and annual expected-occurrence evaluation with end dates, skipped dates, and effective-dated amount changes.
- An Angular Local Storage adapter for the event log, including safe retries for ambiguous writes.
- A small Angular starter screen that imports its synthetic starter transactions into the engine.

The engine does not depend on Angular, browser APIs, or the UI. The Angular app and its versioned budget-sample snapshot are kept separate from the event-ledger types. Existing snapshot transactions are imported once using deterministic event IDs; their `recordedAt` value is the first import time because the old snapshot did not preserve transaction time.

This is an initial engine foundation, not a complete budgeting product. It does not yet model accounts, transfers, liabilities, full financial projections, public holidays, payday adjustments, or transaction-management workflows. See [the architecture guide](docs/architecture.md) for implemented scope and limitations.

## Development

Requirements: Node.js supported by the installed Angular CLI and npm.

```bash
npm install
npm start
```

Run all Angular and engine unit tests, typecheck the standalone engine, and build the Angular client:

```bash
npm test
npm run typecheck:engine
npm run build
```

`npm test` runs the Angular test builder and then Vitest for the independent engine package. Prettier is available for formatting; no lint command is currently configured.

The app uses Local Storage only and has no backend or runtime network dependency. Synthetic data is used; no real financial accounts or personal financial information are connected.

## Project layout

- `packages/financial-engine/` — standalone domain, event log, replay, money, allocation, and recurrence code.
- `src/app/core/persistence/` — browser-only persistence adapters.
- `src/app/core/state/` — Angular signal-based application state and engine integration.
- `src/app/domain/` — existing application snapshot models and synthetic starter data.
- `docs/architecture.md` — event lifecycle, bitemporal semantics, determinism, and roadmap.

## License

YhoBudget is available under the [MIT License](LICENSE).
