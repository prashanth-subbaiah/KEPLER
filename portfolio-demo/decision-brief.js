// Share only the four reproducible inputs from the fictional hiring example.
export function readScenario(hash, scales) {
  const values = new URLSearchParams(hash.slice(1));
  const currency = values.get('currency');
  const amount = values.get('offer') ?? '';
  const minimum = Number(values.get('payments'));
  const period = values.get('period');
  if (!Object.hasOwn(scales, currency) || !/^\d{1,12}$/.test(amount) ||
      Number(amount) > 1e9 * scales[currency] || !Number.isInteger(minimum) ||
      minimum < 1 || minimum > 36 || (period !== '0' && period !== '1')) return null;
  return {currency,amount,minimum,period};
}

export function mountBrief(result) {
  const actions = document.createElement('div');
  actions.id = 'decision-actions';
  const copy = document.createElement('button');
  const print = document.createElement('button');
  const status = document.createElement('span');
  const link = document.createElement('input');
  const context = document.createElement('p');
  context.hidden = true;
  context.id = 'brief-context';
  for (const button of [copy, print]) {
    button.type = 'button';
    button.className = 'secondary';
  }
  copy.textContent = 'Copy scenario link';
  print.textContent = 'Print decision brief';
  link.readOnly = true;
  link.hidden = true;
  link.setAttribute('aria-label', 'Scenario link');
  status.setAttribute('role','status');
  actions.append(copy, print, status, link);
  result.append(actions,context);
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(link.value);
      status.textContent = 'Link copied.';
    } catch {
      link.hidden = false;
      link.focus();
      link.select();
      status.textContent = 'Copy the selected link.';
    }
  });
  print.addEventListener('click', () => window.print());
  return inputs => {
    actions.hidden = !inputs;
    context.textContent = inputs
      ? `${inputs.currency} · ${inputs.period === '0' ? 'Original forecast' : 'Following the first close'} · Minimum ${inputs.payments} payroll payments · 90% reserve coverage target. One fixed monthly hire cost, with no additional revenue from the hire. Other offers are excluded.`
      : '';
    status.textContent = '';
    link.hidden = true;
    if (inputs) {
      const url = new URL(location.href);
      url.search = '';
      url.hash = new URLSearchParams(inputs).toString();
      link.value = url.href;
    }
  };
}
