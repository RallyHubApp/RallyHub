import {test,expect} from '@playwright/test';
const app='6a01dc00702b7dd2a2978c28',origin='http://127.0.0.1:5189';
test('real login component accepts MFA challenge, opts in to server trust, returns to exact saved event and keeps verified token',async({page,context})=>{
 let verified=0,login=0;
 await context.route(/^https?:\/\//,async route=>{
  const u=new URL(route.request().url());
  if(u.origin!==origin)return route.abort();
  if(u.pathname==='/api/apps/'+app+'/auth/login'){
   login++;return route.fulfill({json:{mfa_required:true,mfa_session_token:'synthetic-challenge',mfa_methods:['totp'],next_step:'verify'}});
  }
  if(u.pathname==='/api/apps/'+app+'/auth/mfa/verify'){
   verified++;expect(route.request().postDataJSON()).toEqual({code:'123456',method:'totp',remember_device:true});
   expect(route.request().headers().authorization).toBe('Bearer synthetic-challenge');return route.fulfill({json:{access_token:'server-issued-synthetic-token'}});
  }
  if(u.pathname.includes('/api/apps/public/login-info/'))return route.fulfill({json:{name:'RallyHub',auth_config:{mfa_policy:'required'}}});
  if(['/login','/social-tournival/host/synthetic','/retry'].includes(u.pathname))return route.fulfill({response:await route.fetch({url:origin+'/e2e/authContinuityHarness.html'})});
  return route.continue();
 });
 await context.addInitScript(()=>localStorage.setItem('base44_clear_access_token','true'));
 await page.goto('/login?app_id='+app+'&returnTo=%2Fsocial-tournival%2Fhost%2Fsynthetic');
 await page.getByLabel('Email',{exact:true}).fill('synthetic@example.invalid');
 await page.getByLabel('Password',{exact:true}).fill('synthetic-password');
 await page.getByRole('button',{name:'Log in',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Verify your identity'})).toBeVisible();
 const trusted=page.getByLabel('Remember this private device for 30 days');await expect(trusted).not.toBeChecked();await trusted.check();
 await page.locator('#mfa-code').fill('123456');
 await expect(page.getByRole('heading',{name:'Saved tournament destination'})).toBeVisible();
 expect(login).toBe(1);expect(verified).toBe(1);
 expect(await page.evaluate(()=>localStorage.getItem('base44_access_token'))).toBe('server-issued-synthetic-token');
 await page.reload();
 await expect(page.getByRole('heading',{name:'Saved tournament destination'})).toBeVisible();
 expect(await page.evaluate(()=>localStorage.getItem('base44_access_token'))).toBe('server-issued-synthetic-token');
});
test('a server verification outage offers reconnect instead of silently abandoning the protected event',async({page,context})=>{
 await context.route(/^https?:\/\//,async route=>{const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();if(['/retry','/social-tournival/host/synthetic'].includes(u.pathname))return route.fulfill({response:await route.fetch({url:origin+'/e2e/authContinuityHarness.html'})});return route.continue();});
 await page.goto('/retry?app_id='+app+'&fixture=retry');
 await expect(page.getByRole('heading',{name:'Reconnect to RallyHub'})).toBeVisible();
 await page.getByRole('button',{name:'Try again'}).click();
 await expect(page.getByRole('heading',{name:'Saved tournament destination'})).toBeVisible();
});
test('remembered-device server response skips second verification and retains SDK return destination',async({page,context})=>{
 let logins=0;
 await context.route(/^https?:\/\//,async route=>{const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
 if(u.pathname==='/api/apps/'+app+'/auth/login'){logins++;return route.fulfill({json:{access_token:'trusted-server-session'}});}
 if(['/login','/social-tournival/host/synthetic'].includes(u.pathname))return route.fulfill({response:await route.fetch({url:origin+'/e2e/authContinuityHarness.html'})});return route.continue();});
 await page.goto('/login?app_id='+app+'&from_url='+encodeURIComponent(origin+'/social-tournival/host/synthetic'));
 await page.getByLabel('Email',{exact:true}).fill('synthetic@example.invalid');
 await page.getByLabel('Password',{exact:true}).fill('synthetic-password');
 await page.getByRole('button',{name:'Log in',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Saved tournament destination'})).toBeVisible();
 expect(logins).toBe(1);expect(await page.evaluate(()=>localStorage.getItem('base44_access_token'))).toBe('trusted-server-session');
});
test('security settings require a fresh authenticator code before platform forget-devices call',async({page,context})=>{
 let cleared=0;
 await context.route(/^https?:\/\//,async route=>{const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
 if(u.pathname==='/api/apps/'+app+'/auth/mfa/status')return route.fulfill({json:{methods:['totp']}});
 if(u.pathname==='/api/apps/'+app+'/auth/mfa/trusted-devices/clear'){cleared++;expect(route.request().postDataJSON()).toEqual({code:'123456',method:'totp'});expect(route.request().headers().authorization).toBe('Bearer synthetic-management-grant');return route.fulfill({json:{success:true}});}
 if(u.pathname==='/manage')return route.fulfill({response:await route.fetch({url:origin+'/e2e/authContinuityHarness.html'})});return route.continue();});
 await page.goto('/manage?app_id='+app);
 await page.getByRole('button',{name:'Forget all remembered devices'}).click();expect(cleared).toBe(0);
 await page.locator('#mfa-disable-code').fill('123456');
 await expect(page.getByRole('button',{name:'Forget all remembered devices'})).toBeVisible();expect(cleared).toBe(1);
});
