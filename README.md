# KEPLER · Cash and hiring planning prototype

[Open the public recruiter demo](https://kepler-hiring-demo.orderlycarp8.chatgpt.site/) · [Open the usability study](https://kepler-hiring-demo.orderlycarp8.chatgpt.site/study.html)

KEPLER helps a founder decide when a recurring hire fits the company’s cash plan. Enter a fully loaded monthly cost, the cash reserve to protect and the share of simulated outcomes that must meet it. KEPLER evaluates every possible monthly start through the end of the forecast. Save the proposed date and reason, then revisit the decision using actual closing cash.

## Prototype status

The demo uses a fictional company. Forecast ranges illustrate the model’s assumptions. Predictive accuracy still needs prospective company pilots with actual monthly closes. The workflow covers monthly forecasts, dated payroll, saved hiring commitments and cash reconciliation.

Local verification includes 38 unit tests, 15 authenticated API tests, one migration test and 27 browser checks across Chromium, Firefox and WebKit. Before a production launch, verify email delivery, restore and rollback procedures, backup retention and spending alerts in the hosting account.

## Start locally

From the repository root, run the following in Windows CMD or PowerShell with Node.js 22.13 or newer.

```sh
npm ci
npm run build
npm run db:local
npm run dev
```

Open the printed local address (usually `http://127.0.0.1:5173`). Choose **Try the hiring demo** on the sign-in page or visit **/demo**. The fictional company already has a saved offer and one monthly review. To create a workspace, open **Create account**, enter your email, then enter the code and choose a password. On the portable loopback development server, when no mail provider is configured, read the code in a second terminal in the project folder with `node scripts/read-local-mail.mjs`. Enter your email at the prompt. Local development messages are stored in local D1 and are readable by people with access to that machine. Use a dedicated development database with fictional accounts. Hosted accounts require delivery to the real inbox.

`npm run db:local` compares the local D1 schema with the tracked migrations and applies the missing files in sequence. If upgrading a KEPLER 3 checkout, keep its `.wrangler/state` directory, stop the development server, and run the same four commands in that checkout. Re-running the initializer on the current schema leaves the existing data in place. Subsequent launches only require `npm run dev`.

## Use your own company

1. Create a project in the workspace. Run a forecast with starting cash, monthly income and monthly spending.
2. Choose **Test a hire**. Select the source forecast, enter the offer and test it. For each candidate start, coverage counts the paths that remain above zero and at or above the cash reserve for the full remaining period.
3. Inspect the prior month and the three available stress assumptions. The funding-delay case applies when the model includes a funding round. Save a name, proposed first payment and reason.
4. Under **Record a month**, enter receipts, payments and closing cash or import consecutive monthly totals. Opening cash comes from the previous close or the initial forecast. KEPLER checks reconciliation to the cent before saving the review.
5. Use **Revision to display** to reopen an earlier decision. The review keeps the original forecast end. The comparison with forecast cash uses the original forecast’s median before the proposed hire.

Example CSV for the demo’s starting balance:

```csv
month,opening,received,paid,closing
1,1500000,25000,125000,1400000
```

The plan assumes a fixed monthly employment cost, starting with the first selected payment, and no additional revenue from hiring. Revenue growth, churn, operating costs, gross margin and funding are configurable. Modelled paths use illustrative distributions. Each result depends on those inputs and its seed.

## Verify the release

### Hiring, liquidity, and month-end reviews

Set a minimum number of payroll payments on a hiring offer. Each candidate start now shows the calendar month and the number of payments that fit before the forecast ends. Changing an input in the public demo marks the previous answer as stale.

Open **Cash calendar** in a project for a dated 13-week view. Set opening cash and a reserve, add customer collections, payroll, or one-off payments, then compare two first-payday dates with the scenario without the hire. Record each foreign payment in its original currency, with the conversion rate into project currency and its date. The lowest balance includes payments due before a collection on the same day.

Recording a close adds it to the project ledger. Decisions sharing that period reference the same reconciled cash. Prior decision revisions retain the cash information used at the time. A month-end review carries the operating assumptions forward and allows a revised recurring baseline with a reason.

### Run a company pilot

Use the fictional [participant study](https://kepler-hiring-demo.orderlycarp8.chatgpt.site/study.html) for the five usability sessions. For forecast evaluation, agree with each participating company on which project, target dates and horizon to score, who may see the results, and when to delete shared data. Save forecasts before the target month begins in UTC and record actual cash after that month ends. **Forecast accuracy** shows the median error magnitude, average overestimate, interval width and number of observations. The recent-trend comparison uses at most three prior closes that were known when each forecast was issued. Only rows with both methods are included in paired errors.

Use **Download pilot metrics** to review aggregate results locally before sharing. In the `kepler-pilot-v2` JSON, `groups` contains only forward-looking accuracy metrics. `comparisonGroups` contains in-period forecasts and historical reconstructions, separated by `timing`. `excludedCounts` reports observations with unverifiable timing or early closes. Use only `groups` for predictive performance claims. The export includes currency and amounts that may be commercially sensitive. Compare results by company, currency and horizon. Count each project and close once per chosen decision and horizon.

### Verify recovery

For a local recovery drill, stop the test Worker after recording a decision, cash closes and a correction. Run `node scripts/verify-cash-restore.mjs <test-state-directory> <new-output-directory>`. This makes a SQLite backup, restores it to another new database, and checks schema, data, foreign keys and database integrity. Production recovery requires a separate drill using the hosting account that owns the private D1 database.

```powershell
npm test
npm run build
npx tsc --noEmit
npx playwright install chromium
npm run test:browser
npm run benchmark
```

Browser tests start a local built Worker on port 8791 with a separate migrated database. To run the local API integration suite separately, start `node scripts/browser-test-server.mjs` in one terminal, then use a second terminal:

```powershell
$env:KEPLER_TEST_URL='http://127.0.0.1:8791'
npm run test:integration
```

## Project files

### Correct a close and measure forecast accuracy

On the latest decision revision, open **Correct a closed month**, select the month, edit the receipts or payments, and record the reason. The preview carries the change through subsequent cash balances. Saving creates another decision revision. Select an older revision to see the figures used at the time.

Each new saved hiring decision freezes its monthly cash intervals including the proposed payroll. After recording cash, inspect the backtest to see how many closes fell inside the predicted range at each lead time, the sample count and the median forecast's mean absolute error. The report compares the server issue time and the target calendar month in UTC. Forecasts issued before the first day of the target month qualify for forward-looking accuracy. Those issued during the month are in-period forecasts. Those issued after month-end but before entry of the close are historical reconstructions. For example, an April forecast issued on May 2 and closed on May 4 is historical. The report excludes forecasts issued once the close was known. Early close entries and unverifiable timing are excluded from aggregate metrics. Correcting cash updates the observed balance while preserving the original timing. Older decisions may show their separately labelled pre-hire source forecast. Its classification also considers when the decision assigned that forecast to its target period.

Run `npm run build:demo` to produce the standalone recruiter demo and local usability study in `outputs/recruiter-demo`. Serve that directory with a static HTTP server. The demo includes fictional data and the shared calculation engine. Participant files stay on the participant's device until they choose to give them to a facilitator.

The demo opens in USD and also offers an INR scenario with Indian digit grouping. The fictional INR amounts use a fixed scale of ₹80 per $1, and each currency retains its own offer while the page is open. The study opens the USD scenario for consistent task amounts.

After testing an offer, use **Copy scenario link** to reopen the same currency, cost, decision date and minimum payroll duration. **Print decision brief** produces a copy of the tested result. The public **Cash calendar** has a separate fictional example with 13 weeks of dated payments and receipts.

In the private workspace, choose USD or INR when you create a project. Plans and forecasts use the project's currency. To work with both currencies, create one project for each.

| File or directory | Responsibility |
| --- | --- |
| `lib/engine.js`, `lib/decision.js` | Seeded cash flows, every-month hiring limits, stress cases and capital estimates |
| `lib/server/decisions.ts` | Ownership, persistent revisions, actuals reconciliation and atomic writes |
| `components/decisions/` | Offer editor, comparisons, public fixture and monthly review |
| `db/schema.ts`, `drizzle/` | D1 schema and versioned SQL migrations |
| `test/decision.test.mjs` | Independent exhaustive calculation compared with the optimized search |
| `test/browser/` | Browser workflow for the fictional demo and private review cycle |

For a recruiting walkthrough and five-person usability study, see [the portfolio guide](PORTFOLIO.md). Engineering results and scope are in [the project report](PROJECT_REPORT.md) and [the benchmark](benchmarks/hiring-decisions.md).

## Hosting

The production build targets a Cloudflare Worker with D1 binding `DB`. The Sites workflow deploys the Worker, tracked migrations and assets using your own hosting project. The GitHub copy includes the local database binding. Configure your own hosting project before deploying. KEPLER authenticates private routes with its own verified email accounts and server-side sessions. Configure the Worker secret `RESEND_API_KEY` and the Worker binding `KEPLER_MAIL_FROM` with a sender on a verified Resend domain, then check registration and reset delivery on that deployment. For real delivery during local development, set both in the ignored `.dev.vars` and restart the dev server. Hosting audience settings also govern whether an external visitor can reach the public demo route.
