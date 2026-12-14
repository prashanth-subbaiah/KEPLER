import { analyzeHiring, calendarMonth, needsLongerForecast } from './lib/decision.js';
import { demoScale, fictionalStartMonth, hiringDemo } from './lib/hiring-demo.js';
import { mountBrief, readScenario } from './decision-brief.js';

const byId = id => document.getElementById(id);
const form = byId('offer');
const cost = byId('cost');
const minimum = byId('minimum');
const original = hiringDemo();
const drafts = { USD: '20000', INR: '1600000' };
const lastTests = new Map();
let currency = 'USD';
const updateBrief = mountBrief(byId('verdict').closest('section'));

function invalidate() {
  byId('coverage').hidden = true;
  updateBrief(null);
  byId('verdict').textContent = 'Needs recalculation';
  byId('tested').textContent = 'Select Test offer to check these inputs.';
  for (const id of ['counts', 'previous', 'comparison', 'stress', 'dates']) byId(id).replaceChildren();
  byId('months-panel').hidden = byId('stress-panel').hidden = true;
}

function selectCurrency(code) {
  if (cost.validity.valid) drafts[currency] = cost.value;
  currency = code;
  cost.value = drafts[currency];
  cost.max = String(1e9 * demoScale[currency]);
  byId('cost-currency').textContent = currency;
  render();
}

function render() {
  const elapsed = Number(byId('period').value);
  for (const entry of document.querySelectorAll('a[href*="calendar.html"]')) {
    entry.setAttribute('href','./calendar.html?currency='+currency);
  }
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  const formatter = new Intl.NumberFormat(locale, {style:'currency', currency, maximumFractionDigits:0});
  const money = amount => formatter.format(amount * demoScale[currency]);
  const params = elapsed ? original.reviewed : original.params;
  byId('reserve').textContent = money(params.threshold);
  byId('opening-cash').textContent = money(params.cash);
  byId('receipts').textContent = money(params.revenue);
  byId('spending').textContent = money(params.cost);
  byId('facts').textContent = elapsed
    ? `Month one closed after ${money(original.close.received)} in receipts and ${money(original.close.paid)} in payments. The review covers 23 months.`
    : 'The forecast starts in January 2026 and covers 24 months.';
  if (!form.checkValidity()) { invalidate(); return; }

  const offer = { ...original.offer, monthlyCost: Number(cost.value) / demoScale[currency], minPayrollMonths: Number(minimum.value) };
  const result = analyzeHiring(params, offer);
  const month = result.earliestMonth;
  const label = m => m === null ? 'No qualifying month' : 'Month ' + (elapsed + m);
  const date = m => calendarMonth(fictionalStartMonth, elapsed + m, locale);
  const count = n => n.toLocaleString(locale);
  const key = currency + '/' + elapsed;
  const previous = lastTests.get(key);
  byId('months-panel').hidden = byId('stress-panel').hidden = false;
  byId('verdict').textContent = label(month);
  byId('tested').textContent = month === null
    ? `Tested at ${money(offer.monthlyCost)} per month, requiring at least ${offer.minPayrollMonths} payroll payments.`
    : `${date(month)} · ${result.horizon - month + 1} payroll payments tested at ${money(offer.monthlyCost)} per month.`;
  byId('counts').textContent = month !== null
    ? `${count(result.months[month - 1].covered)} of ${count(result.trials)} outcomes preserve the month-end reserve.`
    : needsLongerForecast(result, offer)
      ? 'Extend the forecast to evaluate a start with the required number of payments.'
      : 'Every available start falls short of the reserve target.';
  byId('coverage').hidden = month === null;
  if (month !== null) byId('coverage-fill').style.width = `${100 * result.months[month - 1].covered / result.trials}%`;
  byId('previous').textContent = month > 1
    ? `${label(month - 1)} preserves the reserve in ${count(result.months[month - 2].covered)} outcomes. The target is ${count(result.requiredPaths)}.` : '';
  const changed = previous && (previous.cost !== offer.monthlyCost || previous.minimum !== offer.minPayrollMonths);
  byId('comparison').textContent = changed
    ? `Previous test: ${label(previous.month)} at ${money(previous.cost)} per month (${previous.minimum} payments required). Current test: ${label(month)}.` : '';
  lastTests.set(key, {month, cost:offer.monthlyCost, minimum:offer.minPayrollMonths});
  updateBrief({currency, offer:cost.value, payments:minimum.value, period:String(elapsed)});

  const stress = result.sensitivities.find(s => s.kind === 'higherCost');
  const enoughPayments = result.horizon - result.selectedMonth + 1 >= offer.minPayrollMonths;
  byId('stress').textContent = label(stress.earliestMonth) + '. ' + (enoughPayments
    ? `Keeping ${label(result.selectedMonth)} would require ${money(stress.extraCash)} extra starting cash to meet the reserve target.`
    : 'Extend the horizon to test the required payroll payments.');
  byId('dates').replaceChildren(...result.months.map(row => {
    const tr = document.createElement('tr');
    tr.insertCell().textContent = date(row.month) + ' · ' + label(row.month);
    tr.insertCell().textContent = String(row.payments);
    tr.insertCell().textContent = count(row.covered) + ' / ' + count(result.trials);
    const qualifies = row.covered >= result.requiredPaths && row.payments >= offer.minPayrollMonths;
    tr.insertCell().textContent = row.payments < offer.minPayrollMonths ? 'Forecast too short' : qualifies ? 'Yes' : 'No';
    tr.classList.toggle('qualifies', qualifies);
    return tr;
  }));
}

for (const input of [cost, minimum]) input.addEventListener('input', invalidate);
form.addEventListener('submit', event => { event.preventDefault(); render(); });
byId('period').addEventListener('change', render);
for (const radio of document.querySelectorAll('input[name="currency"]')) {
  radio.checked = radio.value === currency;
  radio.addEventListener('change', () => selectCurrency(radio.value));
}
function loadScenario() {
  const saved = readScenario(location.hash,demoScale);
  if (!saved) { render(); return; }
  currency = saved.currency;
  drafts[currency] = cost.value = saved.amount;
  minimum.value = String(saved.minimum);
  byId('period').value = saved.period;
  byId('currency-'+currency.toLowerCase()).checked = true;
  byId('cost-currency').textContent = currency;
  cost.max = String(1e9 * demoScale[currency]);
  render();
}
window.addEventListener('hashchange', loadScenario);
loadScenario();
