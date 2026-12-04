# YhoBudget

YhoBudget is an offline-first personal budgeting app for South African households. The first increment establishes the standalone Angular foundation, typed financial records, and versioned browser persistence; budgeting workflows and recurrence are being added in later phases.

## Development

Requirements: Node.js supported by the installed Angular CLI and npm.

```bash
npm install
npm start
```

Run the unit tests and production build with:

```bash
npm test -- --watch=false
npm run build
```

The app runs without a backend. Its synthetic starter data is stored in browser Local Storage under `yhobudget.data`. Monetary amounts are represented as integer cents. Stored data is validated on load and tagged with a schema version; invalid or unsupported data is surfaced rather than silently replaced.

## Project structure

- `src/app/domain/` — financial data models and synthetic sample data.
- `src/app/core/persistence/` — Local Storage adapter and versioned data validation.
- `src/app/core/state/` — signal-based application initialization state.
- `src/app/` — standalone application shell and shared styles.

No YhoMoney code or personal financial data is used.
