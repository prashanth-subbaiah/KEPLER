import { projectCash } from './lib/cash-projection.js';
const field = id => document.getElementById(id);
const form = field('dates-form');
const linkedCurrency = new URLSearchParams(location.search).get('currency');
if (linkedCurrency === 'INR' || linkedCurrency === 'USD') field('currency').value = linkedCurrency;
const formatDate = value => new Date(value + 'T00:00:00Z').toLocaleDateString('en-GB', {day:'numeric',month:'short',timeZone:'UTC'});

function showWeeklyLows(weeks) {
  const balances = weeks.map(week => week.low);
  const highest = Math.max(0, ...balances);
  const lowest = Math.min(0, ...balances);
  const range = highest - lowest || 1;
  const zero = 100 * highest / range;
  const plot = field('weekly-plot');
  plot.style.setProperty('--zero', zero + '%');
  plot.replaceChildren(...balances.map(balance => {
    const slot = document.createElement('div');
    slot.className = 'week-slot';
    const bar = document.createElement('i');
    if (balance < 0) bar.className = 'negative';
    const height = 100 * Math.abs(balance) / range;
    bar.style.top = (balance < 0 ? zero : zero - height) + '%';
    bar.style.height = height + '%';
    slot.append(bar);
    return slot;
  }));
}

function render() {
  field('weekly-chart').hidden = !form.checkValidity();
  if (!form.checkValidity()) {
    field('low').textContent = 'Choose valid dates';
    for (const id of ['cause','shortfall','terms','comparison','weeks']) field(id).replaceChildren();
    return;
  }
  const currency = field('currency').value;
  const scale = currency === 'INR' ? 80 : 1;
  const money = new Intl.NumberFormat(currency==='INR'?'en-IN':'en-US',{style:'currency',currency,maximumFractionDigits:0});
  const fmt = minor => money.format(minor / 100);
  const events = [];
  for (const month of ['04','05','06']) {
    events.push({kind:'expense',label:'Operating payments',amount:30000 * scale,rate:1,date:'2026-'+month+'-10'});
    events.push({kind:'collection',label:'Customer collection',amount:40000 * scale,rate:1,date:month === '04' ? field('collection').value : '2026-'+month+'-28'});
  }
  const plan = {start:'2026-04-01',currency,opening:35000 * scale,reserve:5000 * scale,hire:{monthly:10000 * scale},events};
  const result = projectCash(plan,field('payday').value);
  const without = projectCash(plan,null);
  showWeeklyLows(result.weeks);
  field('low').textContent = fmt(result.lowest.balance);
  field('cause').textContent = formatDate(result.lowest.date)+' · '+result.lowest.label;
  field('shortfall').textContent = result.shortfall ? 'First cash shortfall on '+formatDate(result.shortfall.date)+' at '+result.shortfall.label.toLowerCase()+'.' : result.breach ? 'Cash first falls below the reserve on '+formatDate(result.breach.date)+'.' : 'Cash covers every scheduled payment and meets the reserve throughout the calendar.';
  field('terms').textContent = 'Opening cash '+money.format(plan.opening)+', reserve '+money.format(plan.reserve)+'. Each month includes '+money.format(30000*scale)+' of operating payments on the 10th, '+money.format(40000*scale)+' of collections and '+money.format(plan.hire.monthly)+' per hire payday. Later collections arrive on the 28th.';
  field('comparison').textContent = 'Without the hire, lowest cash is '+fmt(without.lowest.balance)+'. The selected start includes '+result.payments+' hire payments.';
  field('weeks').replaceChildren(...result.weeks.map(week => {
    const row = document.createElement('tr');
    for (const val of [formatDate(week.start),fmt(week.receipts),fmt(week.payments),fmt(week.low),fmt(week.closing)]) row.insertCell().textContent = val;
    return row;
  }));
}
form.addEventListener('submit', e => e.preventDefault());
form.addEventListener('input', render);
render();
