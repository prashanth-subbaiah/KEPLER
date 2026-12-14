# Hiring decision calculation

Measured on December 1, 2026, on an Intel Core i5-12400F running Windows x64 and Node.js 22.13.0. Each timed call evaluates all 24 start dates, the base case and three sensitivity cases, and the extra capital needed for the selected start. The harness uses the same inputs and seed for each repetition. It performs three warmups and reports the nearest-rank median and 95th percentile across 25 measured calls per trial count.

| Trials per forecast | Median | 95th percentile |
| ---: | ---: | ---: |
| 1,000 | 7.35 ms | 27.01 ms |
| 5,000 | 30.21 ms | 33.62 ms |
| 20,000 | 126.45 ms | 135.82 ms |

Run `node scripts/benchmark-decisions.mjs` from the project root to print the current hardware, runtime and measurements. The timer covers the synchronous calculation in one process. Browser rendering, network requests and database writes have separate costs.

## Why the search scales

Each simulated month limits the number of payroll payments the company can afford by then. The tightest bound over the forecast determines that path's earliest feasible start. Later starts on the same path also meet the reserve. Counting those earliest starts and summing cumulatively gives exact coverage for every date, with one scan of the monthly ledger per path and case. A second deterministic pass calculates the starting capital needed on the chosen date. Capital thresholds require sorting the path-level shortfalls.

The independent test in `test/decision.test.mjs` enumerates each start date and applies each payroll payment directly against the same sampled cash ledgers. It checks every base-case coverage count and each sensitivity's earliest start, selected-date coverage, and extra capital.
