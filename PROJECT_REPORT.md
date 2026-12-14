# KEPLER 4 project report

KEPLER helps a founder choose a hiring date, record the reason and revisit the commitment after actual cash changes. It combines a seeded runway model, an every-month hiring search and a persistent decision history. A visitor can explore a fictional company through `/demo`; authenticated company records use a separate workspace.

## From forecast to decision

A founder starts with cash, monthly revenue and operating costs. The model simulates 1,000–20,000 paths across 12, 24 or 36 months. Each path updates income and spending using shared market and monthly shocks. Optional funding has a specified month and probability. Forecast reports include median runway, estimated insolvency frequency, monthly balance percentiles and capital targets.

The hiring analysis evaluates recurring payroll on all candidate start dates with those same paths. Each qualifying path must maintain the reserve and remain solvent at every month through the chosen end date. The sensitivity view changes one assumption at a time and calculates the extra starting cash needed to keep the proposed date. Delayed receipts, delayed funding, or 20% higher payroll can change both the date and the cash requirement.

An offer can be saved with its source forecast, assumptions, selected start, result and reason. Month-end cash inputs must reconcile to the cent and form a continuous sequence. The review uses observed closing cash as the opening position for the remaining period. Variance compares that close with the median cash balance from the original forecast. Historical revisions preserve what the founder knew at the time of each decision.

## Worked result

For the 24-month Sora Instruments example, a $20,000 monthly offer beginning in month 3 retains its $100,000 reserve in 4,478 of 5,000 paths. Month 4 reaches 4,586, passing the target of 4,500. With the offer increased to $24,000, the earliest qualifying month becomes month 7. Following the example's $1.4 million month-one close, the original $20,000 offer first qualifies in month 6 on the original timeline. [Reproduce the demo](PORTFOLIO.md)

## Architecture

| Layer | Design and responsibility |
| --- | --- |
| React with Vinext and Vite | Forecast editor, decision screens, charts and public demo |
| Browser worker | Runs interactive offer previews off the UI thread |
| Cloudflare Worker API | Validates authenticated requests, checks record ownership and recomputes persisted results |
| Shared JavaScript simulation | Seeded operating scenarios and per-path payroll bounds for candidate months |
| Cloudflare D1 with Drizzle | Projects, plans, runs, profiles, activities, decisions, revisions and monthly actuals |
| KEPLER accounts | Verifies email ownership, authenticates passwords, and manages revocable sessions |

Each immutable revision belongs to one hiring decision and records its source run. A version precondition guards edits, and request identifiers distinguish retries from new submissions. Writes for a monthly review and its reconciliation rows are batched together. Numeric CSV imports use the same sequence and reconciliation rules as manual entry. The demonstration uses fictional records in memory.

## Evidence and limits

The [benchmark](benchmarks/hiring-decisions.md) records median and 95th-percentile calculation times across 25 measured calls for each of three scenario counts. The independent numerical test enumerates each start date and checks reserve coverage, stress outcomes and capital against the optimized calculation. Browser tests exercise an anonymous demo and a founder walking from forecast creation through a monthly review. Setup and reproducible commands are in the [README](README.md).

The model uses illustrative distributions. Payroll is fixed once it begins; the user supplies its fully loaded cost. The current review accepts bank cash totals; it does not infer revenue, margins or recurring costs from individual transactions. Reviews cover the remaining months to the original end date. Live publishing, product adoption and user-study outcomes require separate evidence. The [five-person usability protocol](PORTFOLIO.md) provides a way to gather that evidence about usability.
