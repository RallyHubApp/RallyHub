import {test,expect} from '@playwright/test';
const pending={id:'fixture-guest',status:'pending_approval',fullName:'Booking Fixture',experienceLevel:'beginner',sessionId:'shannon-tue',venueName:'Shannon Swimming and Leisure Centre',day:'Tuesday',start:'11:00',end:'12:00',nextDate:'2099-12-01'};
const saved={id:pending.id,status:'approved',approvedSessionLinkId:'session-fixture',approvedSessionDate:pending.nextDate,venueName:pending.venueName,start:pending.start,end:pending.end,amount:5,paymentMethod:'cash'};
async function fixture(page,{persist=false,lockedCheck=false,legacy=false,override=false}={}){
 const calls=[];let writes=0,checks=0;
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());if(u.hostname!=='127.0.0.1')return route.abort();
  if(!u.pathname.startsWith('/__booking-fixture__/'))return u.pathname.startsWith('/api/')?route.abort():route.continue();
  const action=u.pathname.split('/').pop();const request=route.request().postDataJSON();calls.push(action);
  if(action==='admin_templates')return route.fulfill({json:{sumupConfigured:true,templates:[{key:'shannon-tue',venueName:pending.venueName,weekday:'Tuesday',start:'11:00',end:'12:00',fee:5,payment:'cash'}]}});
  if(action==='admin_list')return route.fulfill({json:{requests:[pending]}});
  if(action==='admin_approve'){
   expect(request.requestId).toBe(pending.id);
   expect(request.sessionId).toBe('shannon-tue');
   expect(request.sessionDate).toBe('2099-12-01');
   writes++;
   if(override&&!request.overrideMemberPriority)return route.fulfill({status:409,json:{error:'Members have priority.',overrideAvailable:true}});
   if(override)expect(request.overrideMemberPriority).toBe(true);
   if(writes===1)return route.fulfill({status:legacy?500:429,headers:legacy?{}:{'Retry-After':'2'},json:{error:legacy?'Rate limit exceeded; retry after 2s.':'Booking service rate limit reached.'}});
   return route.fulfill({json:{success:true,request:saved,emailSent:true}});
  }
  if(action==='admin_approval_status'){
   expect(request.requestId).toBe(pending.id);
   checks++;
   if(lockedCheck&&checks===1)return route.fulfill({status:429,json:{error:'Too many requests',retryAfterSeconds:1}});
   return route.fulfill({json:{success:true,request:persist?saved:{id:pending.id,status:'pending_approval'}}});
  }
  return route.fulfill({json:{success:true}});
 });
 await page.goto('/e2e/booking-approval-rate-harness.html?app_id=test&access_token=fixture');
 await expect(page.getByRole('radio',{name:/Shannon/})).toBeChecked();
 return calls;
}
test('phone waits for status, then only repeats approval when Brian presses it again',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const calls=await fixture(page);
 const approve=page.getByRole('button',{name:'Approve & send private link'});
 await approve.click();
 await expect(approve).toBeDisabled();
 await expect(page.getByRole('button',{name:'Check approval status'})).toBeDisabled();
 expect(calls.filter(x=>x.startsWith('admin_approval'))).toEqual([]);
 await expect(page.getByText('Not approved. You can try Approve again. Nothing was resent.',{exact:true})).toBeVisible({timeout:6000});
 expect(calls.filter(x=>x==='admin_approve')).toHaveLength(1);
 expect(calls.filter(x=>x==='admin_approval_status')).toHaveLength(1);
 await approve.click();
 await expect(page.getByText('Approved · booking not completed',{exact:true})).toBeVisible();
 expect(calls.filter(x=>x==='admin_approve')).toHaveLength(2);
 expect(calls.filter(x=>x==='admin_list')).toHaveLength(1);
});
test('desktop resolves a saved approval after legacy throttling without approval or email replay',async({page})=>{
 const calls=await fixture(page,{persist:true,legacy:true});
 const approve=page.getByRole('button',{name:'Approve & send private link'});
 await approve.click();
 await expect(approve).toBeDisabled();
 await expect(page.getByText('Approved · booking not completed',{exact:true})).toBeVisible({timeout:6000});
 await expect(approve).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Copy private link'})).toBeVisible();
 expect(calls.filter(x=>x==='admin_approve')).toHaveLength(1);
 expect(calls.filter(x=>x==='admin_approval_status')).toHaveLength(1);
 expect(calls.filter(x=>x==='admin_list')).toHaveLength(1);
});
test('persistent throttle stops automatic status checks and keeps approval locked',async({page})=>{
 const calls=await fixture(page,{lockedCheck:true});
 const approve=page.getByRole('button',{name:'Approve & send private link'});
 await approve.click();
 await expect.poll(()=>calls.filter(x=>x==='admin_approval_status').length,{timeout:6000}).toBe(1);
 const check=page.getByRole('button',{name:'Check approval status'});
 await expect(check).toBeEnabled({timeout:5000});
 await expect(approve).toBeDisabled();
 expect(calls.filter(x=>x==='admin_approval_status')).toHaveLength(1);
 await check.click();
 await expect(approve).toBeEnabled();
 expect(calls.filter(x=>x==='admin_approve')).toHaveLength(1);
});
test('member-priority override stays explicit',async({page})=>{
 const calls=await fixture(page,{override:true});
 page.once('dialog',dialog=>dialog.dismiss());
 const approve=page.getByRole('button',{name:'Approve & send private link'});
 await approve.click();
 await expect(page.getByText('Guest approval cancelled; member priority retained.',{exact:true})).toBeVisible();
 expect(calls.filter(x=>x==='admin_approve')).toHaveLength(1);
 page.once('dialog',dialog=>dialog.accept());
 await approve.click();
 await expect(page.getByText('Approved · booking not completed',{exact:true})).toBeVisible();
 // One preflight for the cancelled click, then preflight + approved override.
 expect(calls.filter(x=>x==='admin_approve')).toHaveLength(3);
 expect(calls.filter(x=>x==='admin_approval_status')).toHaveLength(0);
});
