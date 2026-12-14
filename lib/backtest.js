import { cashPathSampler } from './engine.js';

/** Issue the monthly cash interval once, alongside the saved decision. */
export function forecastVintage(params, offer) {
  if (!params.months) return [];
  if (!Number.isInteger(offer.selectedMonth) || offer.selectedMonth < 1 || offer.selectedMonth > params.months)
    throw new RangeError('Choose the first payroll month before saving a forecast.');
  const sample = cashPathSampler(params);
  const values = Array.from({ length: params.months }, () => new Float64Array(params.trials));
  for (let trial = 0; trial < params.trials; trial++) {
    const { balances } = sample();
    let solvent = params.cash > 0;
    for (let lead = 1; lead <= params.months && solvent; lead++) {
      const payments = Math.max(0, lead - offer.selectedMonth + 1);
      const cash = balances[lead] - offer.monthlyCost * payments;
      solvent = cash > 0;
      if (solvent) values[lead - 1][trial] = cash;
    }
  }
  return values.map((monthValues, index) => {
    monthValues.sort();
    const quantile = fraction => monthValues[Math.floor((params.trials - 1) * fraction)];
    return { month: index + 1, p10: quantile(.1), p50: quantile(.5), p90: quantile(.9) };
  });
}

// Database timestamps always include a timezone. Never interpret a bare date
// using the browser's clock or local timezone.
function serverTime(value) {
  if (typeof value !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const day = new Date(value.slice(0,10) + 'T00:00:00Z');
  const time = Date.parse(value);
  return Number.isFinite(time) && Number.isFinite(day.getTime()) &&
    day.toISOString().slice(0,10) === value.slice(0,10) ? time : null;
}

function targetPeriod(anchor, month) {
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(anchor ?? '') || !Number.isInteger(month) || month < 1) return null;
  const [year, first] = anchor.split('-').map(Number);
  const start = Date.UTC(year, first + month - 2, 1);
  return {start, end:Date.UTC(year, first + month - 1, 1), label:new Date(start).toISOString().slice(0,7)};
}

function forecastTiming(period, issued, assigned, recorded) {
  if (!period || issued === null || assigned === null || recorded === null) return 'unverified';
  if (recorded < period.end) return 'early-close';
  // A legacy source forecast can only count from when this decision had both
  // the saved source bands and a calendar period assigned to them.
  const available = Math.max(issued, assigned);
  if (available < period.start) return 'prospective';
  if (available < period.end) return 'in-period';
  return 'historical';
}

export function scoreVintages(versions, actuals, originalBands = [], options = {}) {
  const timeline = [...versions].sort((a, b) => a.version - b.version);
  const rows = [];
  const metrics = new Map();
  for (const actual of actuals) {
    const firstClose = timeline.find(v => v.actualThrough >= actual.month);
    if (!firstClose) continue;
    const period = targetPeriod(options.forecastStartMonth, actual.month);
    const recordedAt = options.closeRecordedAt?.[actual.month] ?? null;
    const recorded = serverTime(recordedAt);
    const origins = new Map();
    for (const v of timeline) {
      if (v.version >= firstClose.version) break;
      const lead = actual.month - v.actualThrough;
      if (lead <= 0 || v.knownMonthsAtIssue?.includes(actual.month)) continue;
      const legacy = !v.forecastBands && v.version === 1;
      const band = (legacy ? originalBands : v.forecastBands)?.find(item => item.month === lead);
      if (!band) continue;
      const issuedAt = legacy ? options.sourceIssuedAt : v.createdAt;
      const issued = serverTime(issuedAt);
      const assigned = serverTime(v.createdAt);
      if (recorded !== null && ((issued !== null && issued >= recorded) ||
          (assigned !== null && assigned >= recorded))) continue;
      const timing = forecastTiming(period, issued, assigned, recorded);
      // A later reconstruction must not displace an earlier forward-looking
      // forecast for the same close and model lead.
      origins.set(timing + '/' + lead, {lead, band, v, legacy, timing, issuedAt:issued === null ? null : issuedAt});
    }
    for (const {lead, band, v, legacy, timing, issuedAt} of origins.values()) {
      const error = actual.closing - band.p50;
      // Use the ledger visible when this forecast was issued, including only
      // corrections already known at that point.
      const history = (v.actuals ?? []).filter(row => row.month <= v.actualThrough).slice(-3);
      let baseline = null;
      if (history.length && history.at(-1).month === v.actualThrough) {
        const sum = history.reduce((total, row) => total + row.closing - row.opening, 0);
        baseline = history.at(-1).closing + lead * sum / history.length;
      }
      const inside = actual.closing >= band.p10 && actual.closing <= band.p90;
      const model = legacy ? 'Source forecast before hire' : 'Saved hiring plan';
      rows.push({ month: actual.month, lead, version: v.version, model, timing, issuedAt,
        targetPeriod: period?.label ?? null, recordedAt: recorded === null ? null : recordedAt, ...pickBand(band),
        actual: actual.closing, inside, error, baseline });
      if (timing === 'unverified' || timing === 'early-close') continue;
      const key = timing + '/' + model + '/' + lead;
      const group = metrics.get(key) ?? { timing, lead, model, n: 0, hits: 0, errorSum: 0, absoluteSum: 0, widthSum: 0, pairedCount: 0, pairedModelSum: 0, pairedBaselineSum: 0 };
      group.n++;
      group.hits += Number(inside);
      group.errorSum += error;
      group.absoluteSum += Math.abs(error);
      group.widthSum += band.p90 - band.p10;
      if (baseline !== null) {
        group.pairedCount++;
        group.pairedModelSum += Math.abs(error);
        group.pairedBaselineSum += Math.abs(actual.closing - baseline);
      }
      metrics.set(key, group);
    }
  }
  const groups = [...metrics.values()].sort((a,b) => a.lead - b.lead || a.model.localeCompare(b.model)).map(g => ({
    timing: g.timing, lead: g.lead, model: g.model, n: g.n, hits: g.hits, hitRate: g.hits / g.n,
    meanError: g.errorSum / g.n, meanAbsoluteError: g.absoluteSum / g.n, meanWidth: g.widthSum / g.n,
    pairedCount: g.pairedCount,
    pairedModelError: g.pairedCount ? g.pairedModelSum / g.pairedCount : null,
    pairedBaselineError: g.pairedCount ? g.pairedBaselineSum / g.pairedCount : null,
  }));
  return {rows, groups:groups.filter(g => g.timing === 'prospective'),
    comparisonGroups:groups.filter(g => g.timing !== 'prospective')};
}

function pickBand({p10, p50, p90}) { return {p10, p50, p90}; }
