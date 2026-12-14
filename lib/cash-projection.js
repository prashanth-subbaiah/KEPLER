const dayMs = 86400000;
export function addDays(day, offset) {
    return new Date(Date.parse(day + 'T00:00:00Z') + offset * dayMs).toISOString().slice(0, 10);
}
export function convertedCents(event) {
    // The six-decimal exchange rate applies to an amount recorded to two decimal places.
    const minor = BigInt(Math.round(event.amount * 100));
    const microRate = BigInt(Math.round(event.rate * 1e6));
    return Number((minor * microRate + BigInt(500000)) / BigInt(1000000));
}
function payrollDates(first, start, end) {
    const initial = new Date(first + 'T00:00:00Z');
    const anchor = new Date(start + 'T00:00:00Z');
    const monthsPassed = (anchor.getUTCFullYear() - initial.getUTCFullYear()) * 12 + anchor.getUTCMonth() - initial.getUTCMonth();
    const dates = [];
    for (let offset = Math.max(0, monthsPassed);; offset++) {
        const month = initial.getUTCMonth() + offset;
        const lastDay = new Date(Date.UTC(initial.getUTCFullYear(), month + 1, 0)).getUTCDate();
        const due = new Date(Date.UTC(initial.getUTCFullYear(), month, Math.min(initial.getUTCDate(), lastDay))).toISOString().slice(0, 10);
        if (due > end)
            return dates;
        if (due >= start)
            dates.push(due);
    }
}
export function projectCash(plan, firstPay, committed = []) {
    const end = addDays(plan.start, 90);
    const items = plan.events.filter(e => e.date >= plan.start && e.date <= end).map(e => ({
        label: e.label, date: e.date, delta: convertedCents(e) * (e.kind === 'collection' ? 1 : -1),
    }));
    for (const hire of committed) {
        for (const date of payrollDates(hire.first, plan.start, end))
            items.push({label: hire.name, date, delta: -hire.monthlyCents});
    }
    const payroll = firstPay && plan.hire.monthly > 0 ? payrollDates(firstPay, plan.start, end) : [];
    for (const date of payroll)
        items.push({ label: 'Proposed hire payroll', date, delta: -Math.round(plan.hire.monthly * 100) });
    // Without settlement times, model payments before collections on the same date.
    items.sort((a, b) => a.date.localeCompare(b.date) || Math.sign(a.delta) - Math.sign(b.delta));
    let balance = Math.round(plan.opening * 100);
    const reserve = Math.round(plan.reserve * 100);
    let lowest = { balance, date: plan.start, label: 'Opening cash' };
    let shortfall = balance < 0 ? lowest : null;
    let breach = balance < reserve ? lowest : null;
    const weeks = [];
    let index = 0;
    for (let week = 0; week < 13; week++) {
        const start = addDays(plan.start, week * 7), last = addDays(start, 6);
        let receipts = 0, payments = 0, low = balance;
        while (index < items.length && items[index].date <= last) {
            const entry = items[index++];
            balance += entry.delta;
            receipts += Math.max(0, entry.delta);
            payments += Math.max(0, -entry.delta);
            low = Math.min(low, balance);
            const point = { balance, date: entry.date, label: entry.label };
            if (balance < lowest.balance)
                lowest = point;
            if (!shortfall && balance < 0)
                shortfall = point;
            if (!breach && balance < reserve)
                breach = point;
        }
        weeks.push({ start, last, receipts, payments, low, closing: balance });
    }
    return { weeks, end, lowest, shortfall, breach, payments: payroll.length };
}
