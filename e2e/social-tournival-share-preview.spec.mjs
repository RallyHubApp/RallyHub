import {test,expect} from '@playwright/test';

test('Social Tournival has a branded signed-out landing but actual host screens stay protected',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const calls=[];
 await page.route('**/api/apps/**',async route=>{
  const pathname=new URL(route.request().url()).pathname;
  calls.push(pathname);
  if(pathname.includes('/public-settings/'))return route.fulfill({json:{id:'6a01dc00702b7dd2a2978c28',public_settings:{}}});
  return route.fulfill({status:401,json:{error:'Sign in required'}});
 });
 await page.goto('/social-tournival?share=host');
 await expect(page.getByRole('heading',{name:'Social Tournival',exact:true})).toBeVisible({timeout:15000});
 await expect(page).toHaveTitle('Social Tournival | RallyHub');
 await expect(page.getByText('Play · Connect · Belong',{exact:true})).toBeVisible();
 await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content','https://rallyhub.ie/assets/brand/social-tournival-host-preview.jpg');
 await expect(page.getByRole('link',{name:'Sign in to host',exact:true})).toHaveAttribute('href','/login?returnTo=%2Fsocial-tournival');
 await expect(page.getByRole('link',{name:'Create a RallyHub account',exact:true})).toHaveAttribute('href','/register?returnTo=%2Fsocial-tournival');
 expect(calls.some(path=>path.includes('/functions/socialTournivalTrial'))).toBe(false);
 const host='/social-tournival/host/'+'a'.repeat(32);
 await page.goto(host);
 await expect(page).toHaveURL(url=>url.pathname==='/login'&&url.searchParams.get('returnTo')===host);
 await expect(page.getByRole('heading',{name:'Sign in to RallyHub'})).toBeVisible();
 expect(calls.some(path=>path.includes('/functions/socialTournivalTrial'))).toBe(false);
});
