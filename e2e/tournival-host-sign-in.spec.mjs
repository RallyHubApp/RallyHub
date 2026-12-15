import {test,expect} from '@playwright/test';

test.beforeEach(({page})=>page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort()));

test('signed-out account link gives sign-in and returns to the same referee link',async({page})=>{
 await page.goto('/e2e/tournivalPublicHarness.html?account-access=401');
 await expect(page.getByRole('alert')).toHaveText('Sign in to open this host link');
 const link=page.getByRole('link',{name:'Sign in to RallyHub',exact:true});
 await expect(link).toHaveAttribute('href','/login?returnTo=%2Ftournival%2Fhost%2Fevent_test%3Freferee%3DFinal_0');
 await expect(page.getByText('Loading secure host control…')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Start Match',exact:true})).toHaveCount(0);
 await expect(page.locator('summary').filter({hasText:'Host help'})).toHaveCount(0);
});

test('403 tells a signed-in host to use the account appointed for this event',async({page})=>{
 await page.goto('/e2e/tournivalPublicHarness.html?account-access=403');
 await expect(page.getByRole('alert')).toHaveText('This RallyHub account is not appointed for this event');
 await expect(page.getByRole('link',{name:'Sign in with the appointed account'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Start Match',exact:true})).toHaveCount(0);
 await expect(page.locator('summary').filter({hasText:'Host help'})).toHaveCount(0);
});
