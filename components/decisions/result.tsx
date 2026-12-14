import { money, type Currency } from '../../lib/domain';
import type { Analysis, Offer } from './types';
import {calendarMonth, needsLongerForecast} from '../../lib/decision.js';

const labels = {
  base: 'Offer as entered',
  receiptDelay: 'First month’s customer receipts arrive a month late',
  fundingDelay: 'Expected funding arrives three months late',
  higherCost: 'Monthly cost of the hire rises by 20%'
};

function count(value: number) { return value.toLocaleString('en-US'); }

export default function DecisionResult({ analysis, offer, currency, elapsed, hasFunding, forecastStartMonth }: {
  analysis: Analysis; offer: Offer; currency: Currency; elapsed: number; hasFunding: boolean; forecastStartMonth:string;
}) {
  const first = analysis.earliestMonth;
  const earlier = first !== null && first > 1 ? analysis.months[first - 2] : null;
  const chosen = analysis.months.find(option => option.month === analysis.selectedMonth)!;
  const toMonth = (month: number|null) => month === null ? 'None in this forecast' : calendarMonth(forecastStartMonth, month + elapsed) + ' · Month ' + (month + elapsed);
  const minimum = offer.minPayrollMonths ?? 1;
  const payments = (start:number) => analysis.horizon - start + 1;
  const horizon = analysis.horizon + elapsed;
  return <section className="decision-result" aria-label="Offer results">
    <div className="decision-verdict" role="status" aria-live="polite" aria-atomic="true">
      <h2>{first === null ? 'No start month meets your target' : 'Earliest start: ' + toMonth(first)}</h2>
      {first!==null && <p><strong>{payments(first)} payroll payments</strong> at {money(offer.monthlyCost,currency)} per month from the earliest qualifying start.</p>}
      {needsLongerForecast(analysis,offer) && <p>Extend the forecast to evaluate a qualifying start with at least {minimum} payments.</p>}
      <p>For the tested start in {toMonth(chosen.month)}, the forecast covers {payments(chosen.month)} payments at {money(offer.monthlyCost,currency)}. Month-end cash stays positive and at or above {money(offer.reserve,currency)} in <strong>{count(chosen.covered)} of {count(analysis.trials)} outcomes</strong> through month {horizon}.</p>
      {earlier && <p className="decision-muted">One month before the earliest qualifying start, {count(earlier.covered)} outcomes qualify. Your target requires {count(analysis.requiredPaths)}.</p>}
    </div>
    <p>This scenario tests one fixed monthly payroll cost. It assumes no revenue from the hire and excludes other offers unless their costs are in the forecast. Check dated payments in the cash calendar before committing.</p>
    <details className="decision-disclosure"><summary>Compare every start month</summary>
      <div className="decision-scroll"><table><thead><tr><th>First payment</th><th>Payroll payments</th><th>Outcomes preserving reserve</th><th>Meets both targets</th></tr></thead>
        <tbody>{analysis.months.map(row => <tr key={row.month}><th scope="row">{toMonth(row.month)}</th><td>{payments(row.month)}</td><td>{count(row.covered)} / {count(analysis.trials)}</td><td>{payments(row.month)<minimum?'Forecast too short':row.covered >= analysis.requiredPaths ? 'Yes' : 'No'}</td></tr>)}</tbody></table></div>
    </details>
    <details className="decision-disclosure"><summary>What could change the decision?</summary>
      <p>Each change uses the same simulated conditions. Additional cash is the amount needed today for the selected start to meet the {offer.coverage}% reserve target.</p>
      <div className="decision-scroll"><table><thead><tr><th>Assumption</th><th>Earliest start</th><th>Additional cash</th></tr></thead>
        <tbody>{analysis.sensitivities.filter(row => hasFunding || row.kind !== 'fundingDelay').map(row => <tr key={row.kind}><th scope="row">{labels[row.kind]}</th><td>{toMonth(row.earliestMonth)}</td><td>{payments(chosen.month)<minimum?'Extend forecast':money(row.extraCash,currency)}</td></tr>)}</tbody></table></div>
    </details>
  </section>;
}
