# KEPLER hiring decision demo

Recruiters can [test the fictional offer without signing in](https://kepler-hiring-demo.orderlycarp8.chatgpt.site/). Use the decision-date selector to compare the starting forecast and first monthly close. The full local workspace also demonstrates saved revisions, cash corrections and forecast backtesting.

Sora Instruments has $1.5 million in cash, $25,000 in monthly income and $55,000 in monthly spending. The founder wants to hire an engineer for $20,000 per month while keeping a $100,000 reserve through month 24 in 90% of simulated outcomes. The case is fictional and uses 5,000 paths with seed 42.

## A 90-second interview walkthrough

| Time | Action | What to show |
| --- | --- | --- |
| 0–20 seconds | Open `/demo`. Select revision 1. | Ask when payroll can begin. At least 4,500 of 5,000 paths must retain the reserve. |
| 20–40 seconds | Open **Compare every start month**. | Month 3 qualifies in 4,478 paths. Month 4 qualifies in 4,586. A one-month difference changes the decision. |
| 40–60 seconds | Open **What could change the decision?** | Raising the hiring cost by 20% moves the first qualifying date to month 7. Keeping month 4 would require $68,922 additional cash at inception in this model. |
| 60–90 seconds | Select revision 2 and inspect **Monthly cash review**. | The first month closed at $1.4 million. With 23 months left, the earliest qualifying start moves to month 6 on the original timeline. Both versions remain available. |

The offer uses a fixed cost without a hiring-induced change in revenue. The sensitivity calculation asks what happens if the offer is more expensive, the first month's customer cash contribution arrives one month late, or scheduled funding arrives three months late.

## What to explain in an engineering interview

A later first payment can only reduce cumulative payroll on a fixed path. KEPLER uses each simulated balance to bound the number of monthly payments the company can afford. Its tightest bound identifies the earliest feasible start for that path. Accumulating these first feasible months gives coverage for every start month. An independent exhaustive implementation checks this result against individually applied payroll payments. [Calculation and measurements](benchmarks/hiring-decisions.md)

The browser previews the calculation, and the backend computes the saved result from owned forecast data. Each revision records the offer, assumptions, result and reason. A month closes only if opening cash plus receipts minus payments equals closing cash to the cent; version checks and request keys protect against concurrent edits and retries.

Résumé wording to adapt to your own contribution:

> Developed a React and Cloudflare D1 hiring planner that evaluates every monthly start date across up to 20,000 seeded cash-flow scenarios, records decision revisions and recomputes affordability after reconciled cash closes.

## Five-person usability study

Study status: protocol prepared. No participant sessions or timing results are recorded here.

Open **Usability study** in the standalone hiring demo to run a session. The participant consents locally, opens the fictional demo in a second tab and records an answer for each of two timed tasks. Each response file has a random session identifier. Collect the JSON files with permission. In a fresh study tab, open **Facilitator results**, import all five files together and rate each original explanation. The summary reports unaided attempts, successful task times, interpretation scores and verbatim feedback. Importing the same session twice counts it once.

Recruit five adults who have never used KEPLER. Seek at least two people familiar with paying company expenses and two with little financial-planning experience. Give everyone the same demo state, starting from the sign-in page with no saved session. Use fictional figures only. Ask permission to take anonymous timing notes.

1. Start the timer after reading this prompt: “Sora wants to pay an engineer $20,000 per month. Starting from the original decision, find the earliest month that retains $100,000 in at least 90% of outcomes. Explain why the preceding month misses.”
2. Stop the timer when the participant states the month and the reason, or after three minutes. Record assistance separately. The original answer is month 4; month 3 falls 22 paths short of the 4,500 required.
3. Ask: “After the first monthly close, would you keep the old start date? Show me what changed.” The new earliest month is 6. Record whether the participant distinguishes remaining months from the original timeline.
4. Ask which label or screen slowed them down. Record the participant's words. Avoid coaching until each task ends.

| Participant | Found original start unaided? | Seconds | Explained previous month? | Found reviewed date? | First hesitation |
| --- | --- | --- | --- | --- | --- |
| P1 | | | | | |
| P2 | | | | | |
| P3 | | | | | |
| P4 | | | | | |
| P5 | | | | | |

After all five sessions, publish the count of unaided completions, the median time among successful unaided attempts with its sample size, and the most repeated obstacle. Retest a change using new participants before claiming a usability improvement.
