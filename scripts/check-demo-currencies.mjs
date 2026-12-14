import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

// Run npm run build:demo first. KEPLER_DEMO_URL can point at the published fictional demo.
const assets = new URL('../outputs/recruiter-demo/', import.meta.url);
const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css' };
const paths = new Set(['index.html', 'demo.js', 'style.css', 'study.html', 'study.js',
  'calendar.html','calendar.js','lib/cash-projection.js','decision-brief.js','print.css',
  'lib/engine.js', 'lib/decision.js', 'lib/contracts.mjs', 'lib/hiring-demo.js']);
let baseURL = process.env.KEPLER_DEMO_URL;
let server, browser;
try {
  if (!baseURL) {
    server = createServer(async (request, response) => {
      const file = new URL(request.url, 'http://localhost').pathname.slice(1) || 'index.html';
      if (!paths.has(file)) return response.writeHead(404).end();
      try {
        const data = await readFile(new URL(file, assets));
        response.writeHead(200, { 'Content-Type': types[file.split('.').at(-1)] }).end(data);
      } catch {
        response.writeHead(404).end('Missing demo asset. Run npm run build:demo.');
      }
    });
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    baseURL = 'http://127.0.0.1:' + server.address().port;
  }
  browser = await chromium.launch({ executablePath: process.env.KEPLER_CHROME_PATH || undefined });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(baseURL);
  const usd = page.locator('#currency-usd'), inr = page.locator('#currency-inr');
  const cost = page.locator('#cost'), period = page.locator('#period'), verdict = page.locator('#verdict');
  async function setOffer(value, month) {
    await cost.fill(value);
    await expect(verdict).toHaveText('Needs recalculation');
    await expect(page.locator('#months-panel')).toBeHidden();
    await page.locator('#offer button[type=submit], #offer button:not([type])').last().click();
    await expect(verdict).toHaveText('Month ' + month);
  }
  await expect(usd).toBeChecked();
  await expect(cost).toHaveValue('20000');
  await expect(verdict).toHaveText('Month 4');
  await expect(page.locator('#tested')).toContainText('April 2026 · 21 payroll payments');
  await setOffer('24000', 7);
  await expect(page.locator('#comparison')).toContainText('Previous test: Month 4');
  const share = page.locator('input[aria-label="Scenario link"]');
  const shared = await page.context().newPage();
  await shared.goto(await share.inputValue());
  await expect(shared.locator('#cost')).toHaveValue('24000');
  await expect(shared.locator('#verdict')).toHaveText('Month 7');
  await shared.close();
  const minimum = page.locator('#minimum');
  await minimum.fill('19');
  await page.getByRole('button',{name:'Test offer'}).click();
  await expect(verdict).toHaveText('No qualifying month');
  await expect(page.locator('#counts')).toContainText('Extend the forecast');
  await minimum.fill('1');
  await page.getByRole('button',{name:'Test offer'}).click();
  await inr.check();
  await expect(cost).toHaveValue('1600000');
  await expect(verdict).toHaveText('Month 4');
  await expect(page.locator('main')).toContainText('₹80,00,000');
  await setOffer('1760000', 6);
  await period.selectOption('1');
  await expect(verdict).toHaveText('Month 8');
  await expect(page.locator('#dates tr')).toHaveCount(23);
  await usd.check();
  await expect(cost).toHaveValue('24000');
  await period.selectOption('0');
  await expect(verdict).toHaveText('Month 7');
  await inr.check();
  await expect(cost).toHaveValue('1760000');
  for (const width of [320, 390]) {
    await page.setViewportSize({width, height: 844});
    await expect.poll(() => page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  }
  await page.getByRole('link', {name: /usability study/i}).click();
  await page.getByRole('checkbox', {name: /I agree/}).check();
  await page.getByText('Begin first task').click();
  const [studyDemo] = await Promise.all([
    page.context().waitForEvent('page'),
    page.getByText('Open demo and start timer').click(),
  ]);
  await expect(studyDemo.locator('#currency-usd')).toBeChecked();
  await expect(studyDemo.locator('#cost')).toHaveValue('20000');
  await expect(studyDemo.locator('#verdict')).toHaveText('Month 4');
  await studyDemo.getByRole('link',{name:'Cash calendar'}).click();
  await expect(studyDemo.locator('#low')).toHaveText('-$5,000');
  await expect(studyDemo.locator('#weeks tr')).toHaveCount(13);
  await studyDemo.getByLabel('First customer collection').fill('2026-04-12');
  await expect(studyDemo.locator('#shortfall')).toContainText('15 May');
  await studyDemo.getByLabel('First payday for the hire').fill('2026-04-29');
  await expect(studyDemo.locator('#shortfall')).toContainText('covers every scheduled payment');
  await studyDemo.getByLabel('Scenario currency').selectOption('INR');
  await expect(studyDemo.locator('#low')).toHaveText('₹4,00,000');
  console.log('USD/INR results, Indian grouping, independent offers, month-end review, mobile widths and USD study entry passed.');
} finally {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
}
