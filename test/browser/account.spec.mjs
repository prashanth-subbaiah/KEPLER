import {test, expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {createAccount, readCode, signInBrowser, testEmail} from '../support/account.mjs';

test('a founder registers, returns to their destination and recovers access by email', async ({page,baseURL})=>{
  const email=testEmail(), firstPassword=randomUUID(), newPassword=randomUUID();
  await page.goto('/login?mode=register&next=%2Fprojects');
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button',{name:'Send code',exact:true}).click();
  await expect(page.getByLabel('Email address')).toHaveValue(email);
  await page.getByLabel('Email code').fill(await readCode(baseURL,email));
  await page.getByLabel('Choose a password',{exact:true}).fill(firstPassword);
  await page.getByRole('button',{name:'Create account',exact:true}).click();
  await expect(page).toHaveURL(/\/projects(?:\?|$)/);
  expect((await page.request.get('/api/v3/workspace')).status()).toBe(200);

  await page.goto('/login');
  await page.getByRole('button',{name:/sign out/i}).click();
  expect((await page.request.get('/api/v3/workspace')).status()).toBe(401);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('KEPLER password',{exact:true}).fill(firstPassword);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(/\/overview(?:\?|$)/);

  // Keep the first browser signed in to verify that changing a forgotten password revokes it.
  const recovering=await page.context().browser().newContext({baseURL});
  try {
    const reset=await recovering.newPage();
    await reset.goto('/login');
    await reset.getByRole('link',{name:/forgot password/i}).click();
    await reset.getByLabel('Email address').fill(email);
    await reset.getByRole('button',{name:'Send code',exact:true}).click();
    await expect(reset.getByLabel('Email code')).toBeVisible();
    await reset.getByLabel('Email code').fill(await readCode(baseURL,email));
    await reset.getByLabel('Choose a password',{exact:true}).fill(newPassword);
    await reset.getByRole('button',{name:'Save new password',exact:true}).click();
    await expect(reset.getByRole('status')).toContainText('Password saved');
    expect((await page.request.get('/api/v3/workspace')).status()).toBe(401);
    await reset.getByLabel('Email address').fill(email);
    await reset.getByLabel('KEPLER password',{exact:true}).fill(newPassword);
    await reset.getByRole('button',{name:'Sign in',exact:true}).click();
    await expect(reset).toHaveURL(/\/overview(?:\?|$)/);
    expect((await reset.request.get('/api/v3/workspace')).status()).toBe(200);
  } finally {await recovering.close();}
});

test('the mobile workspace menu supports keyboard dismissal and project-scoped navigation',async({page,baseURL})=>{
  await page.setViewportSize({width:390,height:844});
  await signInBrowser(page,baseURL);
  await page.goto('/');
  await expect(page).toHaveURL(/\/overview(?:\?|$)/);
  const project=await page.getByRole('combobox',{name:'Current project'}).inputValue();
  const menu=page.getByRole('button',{name:'Open navigation'});
  await menu.click();
  const drawer=page.getByRole('dialog',{name:'Workspace menu'});
  await expect(drawer.getByRole('navigation',{name:'Main navigation'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await menu.click();
  await drawer.getByRole('link',{name:'Cash calendar',exact:true}).click();
  await expect(page).toHaveURL(new RegExp('/calendar\\?project='+project+'$'));
  await expect(page.getByRole('combobox',{name:'Current project'})).toHaveValue(project);
});

test('an account owner can delete their account from settings',async({page,baseURL})=>{
  const {email,password,cookie}=await createAccount(baseURL);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:baseURL,httpOnly:true,sameSite:'Lax'}]);
  await page.goto('/settings');
  await page.getByLabel('Current password',{exact:true}).fill(password);
  await page.getByLabel('Type DELETE MY ACCOUNT',{exact:true}).fill('DELETE MY ACCOUNT');
  await page.getByRole('button',{name:'Permanently delete account'}).click();
  await expect(page.getByRole('status')).toContainText('account has been deleted');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('KEPLER password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('alert').filter({hasText:'The email or password was incorrect'})).toBeVisible();
});
