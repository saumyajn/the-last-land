# Silent Analytics

Silent Analytics is a real-workflow analytics platform for alliance stats, formations, and battle reports. It converts game screenshots into structured Firebase data using a Gemini-backed extraction function and analytics dashboards.

This repository is intentionally treated as a production-sensitive app because it is used with real data.

## What It Does

- Extracts player stat screenshots into structured stat records.
- Uses Gemini through Firebase Cloud Functions for screenshot extraction.
- Stores stats, formations, reports, settings, and analytics in Firestore.
- Computes derived combat metrics plus KPT and LPT summaries.
- Restricts player data, workflows, and extraction to verified admin accounts; other visitors see Overview only.
- Exports tabular data for spreadsheet workflows.

## Data Safety Rule

Do not change parsing, formulas, Firebase collection shapes, report aggregation, or export formats without a regression test and explicit approval.

Protected files include:

- `src/utils/calcs.js`
- `src/utils/dbActions.js`
- `src/components/report/ReportPage.jsx`
- `src/components/analytics/AnalyticsPage.jsx`
- `src/components/analytics/AnalyticsSummary.jsx`
- `src/components/stats/DataTable.jsx`

## Editing and Saving Behavior

These UI rules change *when* data is written, never *what* is calculated or saved:

- **Stats table and report cells** save when the cell loses focus (or on Enter), not on every keystroke. Rows still being edited are saved if you leave the page.
- **Atlantis selects and multipliers** save immediately on change/commit.
- **Formation rows and guard-kill multipliers** save after a 0.5 s pause in typing (flushed on page exit).
- **Settings (weights and thresholds)** are saved together with the full player recalculation when **Done** is pressed. Cancel, Esc, or clicking outside discards unsaved changes.
- **Deletes** (players and reports) require confirmation.
- **Renames** are validated: names can't contain `/` and can't collide with an existing player.
- Collapsed sections (report cards, formation groups, charts, Gemini import) are only rendered when opened, which keeps large pages fast.
- The Sheets export uses a `no-cors` request, so the app can only confirm the data was *sent*; check the sheet to confirm it was written.

## Architecture

```mermaid
flowchart LR
  User["Admin or visitor"] --> UI["React CRA + MUI app"]
  UI --> Auth["Firebase Auth"]
  UI --> Firestore["Firestore collections"]
  UI --> Extract["Firebase Callable Gemini extraction"]
  Extract --> Calcs["Current stat, KPT, and LPT formulas"]
  Calcs --> Firestore
  Firestore --> Analytics["Analytics and export views"]
```

More detail:

- [Architecture](docs/ARCHITECTURE.md)
- [Calculation Audit](docs/CALCULATION_AUDIT.md)
- [Data Safety, Firestore Contract, Admin Security, and Fixtures](docs/DATA_SAFETY.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Roadmap and Refactor Plan](docs/ROADMAP_AND_REFACTOR.md)

## Tech Stack

- React 19 with Create React App
- Material UI
- Firebase Auth
- Firebase Firestore
- Firebase Cloud Functions for Python
- Gemini API
- Jest and React Scripts test runner

## Local Development

```bash
npm install
npm start
```

Local app:

```bash
http://localhost:3000
```

Production Firebase remains the default unless emulator mode is explicitly enabled.

## Local Data Testing With Emulators

Use this path when testing extraction, report, analytics, or UI changes without touching real Firebase data.

Terminal 1:

```bash
npm.cmd run emulators
```

Terminal 2:

```bash
npm.cmd run seed:emulators
```

Terminal 3:

```bash
npm.cmd run start:emulators
```

`start:emulators` checks that Auth and Firestore emulators are reachable before launching React. It defaults the local app to `http://localhost:3001` to avoid conflicts with other CRA apps on port 3000.

The seed script writes synthetic data only to the Firestore emulator.

Extraction in emulator mode uses the local Functions emulator and Gemini API. App reads and writes use local Auth and Firestore emulators.

In PowerShell, use `npm.cmd` instead of `npm` if script execution policy blocks `npm.ps1`.

## Tests

```bash
npm test -- --watchAll=false
```

Current tests lock down calculator, KPT/LPT, color, troop summary, and export-helper behavior so future refactors do not accidentally change real data workflows.

## Build

```bash
npm run build
```

## Firebase Functions

```bash
cd functions
pip install -r requirements.txt
cd ..
firebase deploy --only functions
```

## Production Direction

The strongest next steps are not UI-heavy. They are:

- Add fixture-based extraction regression tests using representative screenshots.
- Move admin authorization from hardcoded email lists toward custom claims or a Firestore role document.
- Add extraction confidence and manual review states without changing current saved output.
- Migrate carefully from CRA to Vite + TypeScript only after behavior is locked by tests.
- Document Firebase rules and collection contracts before changing access control.
