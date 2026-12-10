import {test,expect} from '@playwright/test';

async function open(page,suffix=''){
 await page.route('**/*',route=>{
   const host=new URL(route.request().url()).hostname;
   return ['127.0.0.1','localhost'].includes(host)?route.continue():route.abort();
 });
 await page.goto('/e2e/rallyhubHeaderHarness.html'+suffix);
}
test('real RallyHub header uses the small photo response and reuses it on navigation',async({page})=>{
 await open(page);
 const photo=page.locator('header img');
 await expect(photo).toHaveAttribute('src',/^data:image\/gif/);
 await expect(photo).toHaveCSS('object-position','25% 42%');
 expect(await page.evaluate(()=>window.headerFixtureCalls)).toEqual(['header_profile']);
 await page.getByRole('link',{name:'Open the next test page'}).click();
 await expect(page.getByRole('heading',{name:'Next test page'})).toBeVisible();
 await expect(photo).toHaveAttribute('src',/^data:image\/gif/);
 expect(await page.evaluate(()=>window.headerFixtureCalls)).toEqual(['header_profile']);
});
test('a throttled photo read gives initials without automatic retry or a full snapshot',async({page})=>{
 await open(page,'?busy');
 await expect.poll(()=>page.evaluate(()=>window.headerFixtureCalls.length)).toBe(1);
 await expect(page.locator('header').getByText('HF',{exact:true})).toBeVisible();
 await page.getByRole('link',{name:'Open the next test page'}).click();
 await expect(page.getByRole('heading',{name:'Next test page'})).toBeVisible();
 expect(await page.evaluate(()=>window.headerFixtureCalls)).toEqual(['header_profile']);
});
test('a signed-out shell does not request the profile photo',async({page})=>{
 await open(page,'?signedout');
 await expect(page.getByRole('button',{name:'Sign In',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>window.headerFixtureCalls)).toEqual([]);
});
