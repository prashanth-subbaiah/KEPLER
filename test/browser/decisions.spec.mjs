import { test, expect } from '@playwright/test';
import { signInBrowser } from '../support/account.mjs';
import { randomUUID } from 'node:crypto';
import { defaults } from '../../lib/engine.js';

async function pilotSummary(page, region) {
  const downloaded = page.waitForEvent('download');
  await region.getByRole('button', {name:'Download pilot metrics'}).click();
  const stream = await (await downloaded).createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

test('a visitor can explore the fictional company without signing in', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link',{name:'Create account'})).toBeVisible();
  await page.getByRole('button',{name:'Higher payroll'}).click();
  await expect(page.getByText('Month 7',{exact:true})).toBeVisible();
  await page.getByRole('link', { name: 'Try the hiring demo' }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await page.getByLabel('Scenario currency').selectOption('INR');
  await expect(page.getByLabel('Monthly hiring cost')).toHaveValue('1600000');
  await page.getByLabel('Minimum payroll payments').fill('36');
  await page.getByRole('button', { name: 'Test offer', exact: true }).click();
  await expect(page.getByText('Extend the forecast to evaluate a qualifying start with at least 36 payments.')).toBeVisible();
  await page.getByLabel('Scenario currency').selectOption('USD');
  await expect(page.getByLabel('Monthly hiring cost')).toHaveValue('20000');
  await page.getByLabel('Monthly hiring cost').fill('12000');
  await page.getByRole('button', { name: 'Test offer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Monthly cash review' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save decision', exact: true })).toHaveCount(0);
});

test('a founder closes two months, corrects the first, and reopens the original cash records', async ({ page, baseURL }) => {
  await signInBrowser(page,baseURL);
  await page.goto('/onboarding');
  await page.getByLabel('Company or project name').fill('Browser test company');
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.getByLabel('Cash available').fill('1500000');
  await page.getByLabel('Monthly income').fill('25000');
  await page.getByLabel('Monthly spending').fill('55000');
  await page.getByRole('button', { name: 'Run forecast' }).click();
  await page.getByRole('link', { name: 'Test a hire', exact: true }).click();
  // These target months ended before all the real server saves in this workflow.
  await page.getByLabel('First forecast month').fill('2000-01');
  await page.getByLabel('Monthly hiring cost').fill('20000');
  await page.getByLabel('Cash reserve', { exact: false }).fill('100000');
  await page.getByRole('button', { name: 'Test offer', exact: true }).click();
  await page.getByLabel('Decision name').fill('First engineering hire');
  await page.getByLabel('Reason for this decision').fill('Protect the cash reserve for two years.');
  await page.getByRole('button', { name: 'Save decision', exact: true }).click();
  await expect(page).toHaveURL(/\/decisions\/[^/?]+/);
  await page.getByText('Record a month', { exact: true }).click();
  await page.getByLabel('Cash received').fill('15000');
  await page.getByLabel('Cash paid').fill('55000');
  await page.getByLabel('Closing cash').fill('1460001');
  await expect(page.getByRole('button', { name: 'Save month and review' })).toBeDisabled();
  await page.getByLabel('Closing cash').fill('1460000');
  await page.getByRole('button', { name: 'Save month and review' }).click();
  const revisions = page.getByLabel('Revision to display');
  await expect(revisions.locator('option')).toHaveCount(2);
  await page.reload();
  await revisions.selectOption('1');
  await expect(page.getByText('Protect the cash reserve for two years.', {exact:true}).first()).toBeVisible();
  await revisions.selectOption('2');
  await expect(page.getByText('$1,460,000', { exact: true }).first()).toBeVisible();
  await page.getByText('Record a month', { exact: true }).click();
  await page.getByLabel('Cash received', { exact: true }).fill('20000');
  await page.getByLabel('Cash paid', { exact: true }).fill('50000');
  await page.getByLabel('Closing cash', { exact: true }).fill('1430000');
  await page.getByRole('button', { name: 'Save month and review' }).click();
  await expect(revisions).toHaveValue('3');
  const accuracy = page.getByRole('region', { name: 'Forecast accuracy' });
  await expect(accuracy.getByRole('table', {name:'Historical reconstructions', exact:true})).toBeVisible();
  const beforeCorrection = await pilotSummary(page, accuracy);
  expect(beforeCorrection.groups).toEqual([]);
  expect(beforeCorrection.comparisonGroups.map(g=>[g.timing,g.lead,g.n])).toEqual([
    ['historical',1,2], ['historical',2,1],
  ]);
  await page.getByText('Correct a closed month', { exact: true }).click();
  await page.getByLabel('Month to correct').selectOption('1');
  await page.getByLabel('Corrected cash paid').fill('55123.45');
  const preview = page.getByRole('table', { name: 'Correction preview' });
  await expect(preview.getByRole('cell', { name: '$1,429,876.55', exact:true })).toBeVisible();
  const apply = page.getByRole('button', { name: 'Save correction' });
  await expect(apply).toBeDisabled();
  await page.getByLabel('Reason for correction').fill('Included a bank charge in the first month.');
  await apply.click();
  await expect(revisions).toHaveValue('4');
  await page.reload();
  await expect(revisions).toHaveValue('4');
  const ledger = page.getByRole('table', { name:'Recorded monthly cash' });
  const corrected = await pilotSummary(page, accuracy);
  expect(corrected.format).toBe('kepler-pilot-v2');
  expect(corrected.groups).toEqual([]);
  expect(corrected.comparisonGroups.map(g=>[g.timing,g.lead,g.n])).toEqual(
    beforeCorrection.comparisonGroups.map(g=>[g.timing,g.lead,g.n]));
  await expect(accuracy.getByRole('table', {name:'Historical reconstructions', exact:true})).toBeVisible();
  await accuracy.getByText('Inspect the forecast and close behind each score').click();
  // Both historical vintages should use the corrected month-two cash balance.
  await expect(accuracy.getByRole('cell', {name:'$1,429,877', exact:true})).toHaveCount(2);
  await expect(ledger.getByRole('row').last().getByRole('cell').first()).toHaveText('$1,459,876.55');
  await expect(ledger.getByRole('row').last().getByRole('cell').last()).toHaveText('$1,429,876.55');
  await revisions.selectOption('3');
  await expect(ledger.getByRole('row').last().getByRole('cell').first()).toHaveText('$1,460,000');
  await expect(ledger.getByRole('row').last().getByRole('cell').last()).toHaveText('$1,430,000');
  await expect(page.getByText('Correct a closed month', {exact:true})).toHaveCount(0);
});

test('pilot accuracy includes only the prospective target of a multi-month forecast', async ({ page, baseURL }) => {
  await signInBrowser(page,baseURL);
  const workspace = await page.request.get(baseURL+'/api/v3/workspace');
  expect(workspace.ok()).toBeTruthy();
  const {defaultProjectId:projectId} = await workspace.json();

  // A frozen server response allows one issuance to span three distinct periods
  // without relying on the machine's current date or overriding production clocks.
  const id = randomUUID(), issued = '2000-02-15T12:00:00.000Z', recorded = '2000-04-01T00:00:00.000Z';
  const actuals = [1,2,3].map(month=>({month,opening:100,received:0,paid:0,closing:100}));
  const initial = {
    version:1, runId:'mixed-timing', forecastStartMonth:'2000-01', createdAt:issued, actualThrough:0,
    params:{...defaults,cash:100}, offer:{monthlyCost:0,reserve:0,coverage:90,selectedMonth:1},
    reason:'Cash review', analysis:null, expectedClosing:null, variance:null, knownMonthsAtIssue:[], actuals:[],
    forecastBands:[1,2,3].map(month=>({month,p10:month===3?90:190,p50:month===3?100:200,p90:month===3?110:210})),
  };
  const detail = {
    decision:{id,projectId,runId:initial.runId,name:'Quarterly cash review',currency:'USD',createdAt:issued,forecastStartMonth:'2000-01'},
    versions:[{...initial,version:2,createdAt:recorded,actualThrough:3,actuals,forecastBands:[]},initial],
    actuals,closeRecordedAt:{1:recorded,2:recorded,3:recorded},
  };
  await page.route(baseURL+'/api/v3/decisions/'+id, route=>route.fulfill({json:detail}));
  await page.goto('/decisions/'+id+'?project='+projectId);
  const accuracy = page.getByRole('region',{name:'Forecast accuracy'});
  await expect(accuracy.getByRole('table',{name:'Forward-looking accuracy by model lead'})).toContainText('1 of 1');
  await expect(accuracy.getByRole('table',{name:'In-period forecasts', exact:true})).toContainText('0 of 1');
  await expect(accuracy.getByRole('table',{name:'Historical reconstructions', exact:true})).toContainText('0 of 1');

  const summary = await pilotSummary(page, accuracy);
  expect(summary.format).toBe('kepler-pilot-v2');
  expect(summary.groups).toHaveLength(1);
  expect(summary.groups[0]).toMatchObject({lead:3,n:1,hits:1,meanAbsoluteError:0});
  expect(summary.comparisonGroups).toHaveLength(2);
  expect(summary.comparisonGroups).toEqual(expect.arrayContaining([
    expect.objectContaining({timing:'historical',lead:1,n:1,hits:0,meanAbsoluteError:100}),
    expect.objectContaining({timing:'in-period',lead:2,n:1,hits:0,meanAbsoluteError:100}),
  ]));
});
