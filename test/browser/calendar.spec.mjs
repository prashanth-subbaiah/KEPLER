import { test, expect } from '@playwright/test';
import { signInBrowser } from '../support/account.mjs';
import { randomUUID } from 'node:crypto';

test('calendar preserves FX provenance and updates a payroll shortfall after rescheduling a collection',async({page,baseURL})=>{
  await signInBrowser(page,baseURL);
  await page.goto('/calendar');
  await expect(page.getByText('Enter opening cash or add a scheduled payment or collection to see the projected balance.')).toBeVisible();
  await expect(page.getByText('Reserve held',{exact:true})).toHaveCount(0);
  await page.getByLabel('Window starts').fill('2027-06-01');
  await page.getByLabel('Opening cash').fill('900');
  await expect(page.getByRole('rowheader',{name:'Before hire'})).toBeVisible();
  await page.getByLabel('Minimum reserve').fill('50');
  await page.getByLabel('Monthly payroll').fill('1000');
  await page.getByLabel('First pay date',{exact:true}).fill('2027-06-15');
  await page.getByLabel('Alternative first pay date').fill('2027-06-30');
  await page.getByRole('button',{name:'Add movement'}).click();
  await page.getByLabel('Description').fill('Customer settlement');
  await page.getByLabel('Settlement date').fill('2027-06-28');
  await page.getByLabel('Original amount').fill('160000');
  await page.getByLabel('Payment currency').selectOption('INR');
  await page.getByLabel('USD per 1 INR').fill('0.0125');
  await page.getByLabel('Exchange rate date').fill('2027-06-01');
  await page.getByRole('button',{name:'Apply to preview'}).click();
  const firstPay=page.getByRole('row').filter({has:page.getByRole('rowheader',{name:'First pay Jun 15, 2027'})});
  await expect(firstPay.locator('td').nth(2)).toContainText('Jun 15, 2027');
  await page.getByRole('button',{name:'Save calendar'}).click();
  await expect(page.getByRole('status')).toContainText('Calendar saved');
  await page.reload();
  await expect(page.getByText('1 INR = 0.0125 USD',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Edit Customer settlement'}).click();
  await page.getByLabel('Settlement date').fill('2027-06-10');
  await page.getByRole('button',{name:'Apply to preview'}).click();
  await expect(firstPay.locator('td').nth(2)).toContainText('Aug 15, 2027');
  await page.getByRole('button',{name:'Save calendar'}).click();
  await expect(page.getByRole('status')).toContainText('Calendar saved');
});

test('a linked payday stays provisional until dated operating cash is reconciled and saved', async ({page,baseURL})=>{
  await signInBrowser(page,baseURL);
  async function post(path,data){
    const response=await page.request.post(baseURL+'/api/v3/'+path,{data});
    expect(response.ok(),await response.text()).toBeTruthy();
    return response.json();
  }
  const {project}=await post('projects',{name:'Payday review',currency:'USD'});
  const {defaults}=await import('../../lib/engine.js');
  const params={...defaults,cash:10000,revenue:0,cost:100,growth:0,churn:0,costGrowth:0,margin:100,months:12,trials:1000};
  const {run}=await post('runs',{projectId:project.id,name:'Operating plan',params,requestId:randomUUID()});
  const {decision}=await post('decisions',{runId:run.id,forecastStartMonth:'2027-04',name:'Hire',reason:'Test first payroll',
    offer:{monthlyCost:50,reserve:100,coverage:90,selectedMonth:1},requestId:randomUUID()});
  const url='/calendar?project='+project.id;
  await page.goto(url+'&decision='+decision.id);
  const earliest=page.getByText('Earliest first payroll preserving the reserve',{exact:true});
  const provisional=page.getByText('Provisional payday',{exact:true});
  await expect(provisional).toBeVisible();
  await expect(earliest).toHaveCount(0);
  await expect(page.getByText('$100 still to date',{exact:true})).toHaveCount(3);
  const review=async()=>{
    for(const name of ['Customer collections reviewed','Existing payroll reviewed','Rent and other bills reviewed']){
      await page.getByLabel(name).check();
    }
  };
  const save=async()=>{
    await page.getByRole('button',{name:'Save calendar'}).click();
    await expect(page.getByRole('status')).toContainText('Calendar saved');
  };
  await review();
  await save();
  await expect(earliest).toHaveCount(0);
  for(const month of ['04','05','06']){
    await page.getByRole('button',{name:'Add movement'}).click();
    await page.getByLabel('Description').fill('Rent '+month);
    await page.getByRole('combobox',{name:'Type',exact:true}).selectOption('expense');
    await page.getByLabel('Settlement date').fill('2027-'+month+'-10');
    await page.getByLabel('Original amount').fill('100');
    await page.getByRole('button',{name:'Apply to preview'}).click();
  }
  await expect(page.getByLabel('Rent and other bills reviewed')).not.toBeChecked();
  await expect(earliest).toHaveCount(0);
  await review();
  await expect(earliest).toHaveCount(0);
  await save();
  await expect(earliest).toBeVisible();
  await page.goto(url);
  await expect(earliest).toBeVisible();
  await page.getByRole('button',{name:'Commit this hire'}).click();
  await expect(page.getByRole('status')).toContainText('Hire committed');
  await page.reload();
  await expect(page.getByText(/Hire · .* per month from/)).toBeVisible();
  await page.getByRole('button',{name:'Edit Rent 06'}).click();
  await page.getByLabel('Original amount').fill('80');
  await page.getByRole('button',{name:'Apply to preview'}).click();
  await expect(provisional).toBeVisible();
  await expect(page.getByText('$20 still to date')).toBeVisible();
  await save();
  await page.reload();
  await expect(provisional).toBeVisible();
  await expect(earliest).toHaveCount(0);
});

