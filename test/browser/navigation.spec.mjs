import {test,expect} from '@playwright/test';
import {signInBrowser} from '../support/account.mjs';
import {defaults} from '../../lib/engine.js';

test('a direct plan link restores its company and carries it through desktop navigation',async({page,baseURL})=>{
  await page.setViewportSize({width:1280,height:800});
  await signInBrowser(page,baseURL);
  const post=async(path,data)=>{
    const response=await page.request.post('/api/v3/'+path,{data,headers:{origin:baseURL}});
    expect(response.status()).toBe(201);
    return response.json();
  };
  const baseline=await (await page.request.get('/api/v3/workspace')).json();
  const {project}=await post('projects',{name:'Mumbai studio',currency:'INR'});
  const {plan}=await post('plans',{name:'Studio operating plan',projectId:project.id,currency:'INR',params:defaults});

  // Open an old bookmark that still points at another selected company.
  await page.goto('/plans/'+plan.id+'?project='+baseline.defaultProjectId);
  await expect(page.getByRole('heading',{name:plan.name,exact:true})).toBeVisible();
  await expect(page.getByLabel('Current project')).toHaveValue(project.id);
  await expect(page).toHaveURL(new RegExp('/plans/'+plan.id+'\\?project='+project.id+'$'));
  const navigation=page.getByRole('navigation',{name:'Main navigation'});
  await expect(navigation.getByRole('link',{name:'Saved plans'})).toHaveAttribute('aria-current','page');
  await navigation.getByRole('link',{name:'Compare forecasts'}).click();
  await expect(page.getByRole('heading',{name:'Compare forecasts',exact:true})).toBeVisible();
  await navigation.getByRole('link',{name:'Stress test'}).click();
  await expect(page.getByRole('heading',{name:'Stress test',exact:true})).toBeVisible();
  await expect(page.getByLabel('Current project')).toHaveValue(project.id);
  for(const width of [1280,960,390,320]){
    await page.setViewportSize({width,height:800});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
});
