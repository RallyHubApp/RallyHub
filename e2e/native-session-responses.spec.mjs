import {test,expect} from '@playwright/test';
for(const viewport of [{width:360,height:720},{width:1440,height:900}]){
 test('member actions fit and reconcile at '+viewport.width,async({page})=>{
  await page.setViewportSize(viewport);
  await page.goto('/e2e/nativeSessionResponsesHarness.html');
  await page.getByRole('button',{name:'Decline',exact:true}).click();
  await expect(page.getByText('Declined · 0 of 18 booked',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Accept',exact:true}).click();
  await expect(page.getByText('Booked · 1 of 18 booked',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Cancel booking',exact:true}).click();
  await page.getByRole('button',{name:'Keep booking'}).click();
  await expect(page.getByText('Booked · 1 of 18 booked',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Cancel booking',exact:true}).click();
  await page.getByRole('button',{name:'Confirm cancellation'}).click();
  await expect(page.getByText('Cancelled · 0 of 18 booked',{exact:true})).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Could not verify the response');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
 });
}

test('assigned host and independent member browser share one persisted occurrence, not a subgroup or payment write',async({browser})=>{
 const [{mkdtempSync,rmSync},{tmpdir},{join},{openMemberSessionSqliteBackend},{createMemberSessionTransactionalStore},{createMemberSessionIsolatedGateway}]=await Promise.all([
  import('node:fs'),import('node:os'),import('node:path'),import('../testing/ccc/memberSessionSqliteBackend.mjs'),
  import('../base44/shared/memberSessionTransactionalStore.mjs'),import('../base44/shared/memberSessionIsolatedGateway.mjs'),
 ]);
 const dir=mkdtempSync(join(tmpdir(),'rh-browser-native-')),raw=openMemberSessionSqliteBackend(join(dir,'fixtures.sqlite'));
 const host=await browser.newContext({viewport:{width:360,height:720}});
 const member=await browser.newContext({viewport:{width:390,height:800}});
 try{
  const time=Date.now(), scope={tenantId:'practice',clubId:'practice',rehearsalId:'private',season:'2027',mode:'yellow'};
  const f={tenant_id:'practice',club_id:'practice'};
  const store=createMemberSessionTransactionalStore(raw,{clock:()=>time});
  store.initialize(scope,{
   accounts:{host:{role:'host',active:true},member:{role:'member',active:true}},
   members:{member:{person:{id:'member',tenant_id:'practice',full_name:'Demo Player'},
    access:{...f,id:'m-access',user_id:'member',person_id:'member',status:'active',relationship_type:'member',permission_bundle:'member'},
    membership:{...f,id:'m-membership',membership_season:'2027',person_id:'member',membership_status:'paid_active',relationship_type:'member'}}},
   groups:[{...scope,id:'group',active:true,personIds:[]}],
   sessions:[{...scope,id:'fixture-session',title:'Monday practice',hostUserId:'host',invitationGroupId:'group',active:true,status:'registration_open',
    startsAt:time+600000,updatedAt:time-2000,capacity:18,feeMinor:0,currency:'EUR',holdMs:80000,
    rows:{},outbox:[],processed:[],queueSequence:0,revision:0}],
  });
  for(const [context,accountId] of [[host,'host'],[member,'member']]){
   const gateway=createMemberSessionIsolatedGateway({scope,store,clock:()=>time,
    authenticate:async()=>({authenticated:true,accountId,tenantId:scope.tenantId,clubId:scope.clubId})});
   await context.route('**/__yellow_session_role_gateway__',async route=>{
    const incoming=route.request();
    const res=await gateway(new Request(incoming.url(),{method:'POST',body:incoming.postData()}));
    await route.fulfill({status:res.status,contentType:'application/json',body:await res.text()});
   });
  }
  const h=await host.newPage(), m=await member.newPage();
  await Promise.all([h.goto('/e2e/nativeSessionResponsesHarness.html?role=host'),m.goto('/e2e/nativeSessionResponsesHarness.html?role=member')]);
  await expect(m.getByText('No upcoming member sessions to show.')).toBeVisible();
  await h.getByLabel('Invite a club member').selectOption({label:'Demo Player'});
  await h.getByRole('button',{name:'Invite to this session'}).click();
  await expect(h.getByRole('status')).toContainText('Invitation added');
  await m.getByRole('button',{name:'Refresh'}).click();
  await m.getByRole('button',{name:'Accept',exact:true}).click();
  await expect(m.getByText('Booked · 1 of 18 booked',{exact:true})).toBeVisible();
  await h.getByRole('button',{name:'Refresh'}).click();
  await h.getByLabel('Attendance for Demo Player').selectOption('present');
  await expect(h.getByRole('status')).toContainText('Attendance saved');
  await expect(h.getByLabel('Attendance for Demo Player')).toHaveValue('present');
  await m.getByRole('button',{name:'Refresh'}).click();
  await expect(m.getByText('Booked · 1 of 18 booked',{exact:true})).toBeVisible();
  await expect(m.getByLabel('Attendance for Demo Player')).toHaveCount(0);
  expect(await h.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
 }finally{
  await host.close();await member.close();raw.close();rmSync(dir,{recursive:true,force:true});
 }
});
