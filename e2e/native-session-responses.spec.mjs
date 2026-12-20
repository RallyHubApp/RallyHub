import {test,expect} from '@playwright/test';
for(const viewport of [{width:360,height:720},{width:1440,height:900}]){
 test('member actions fit and reconcile at '+viewport.width,async({page})=>{
  await page.setViewportSize(viewport);
  await page.goto('/e2e/nativeSessionResponsesHarness.html');
  await page.getByRole('button',{name:'Decline',exact:true}).click();
  await expect(page.getByText('Declined',{exact:true})).toBeVisible();
  await expect(page.getByText('0 of 18 booked',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Accept',exact:true}).click();
  await expect(page.getByText('Booked',{exact:true})).toBeVisible();
  await expect(page.getByText('1 of 18 booked',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Cancel booking',exact:true}).click();
  await page.getByRole('button',{name:'Keep booking'}).click();
  await expect(page.getByText('Booked',{exact:true})).toBeVisible();
  await expect(page.getByText('1 of 18 booked',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Cancel booking',exact:true}).click();
  await page.getByRole('button',{name:'Confirm cancellation'}).click();
  await expect(page.getByText('Cancelled',{exact:true})).toBeVisible();
  await expect(page.getByText('0 of 18 booked',{exact:true})).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Could not verify the response');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
 });
}

test('assigned host and independent member browser share one persisted occurrence, not a subgroup or payment write',async({browser})=>{
 const [{mkdtempSync,rmSync},{tmpdir},{join},{openTransactionalScopeSqlite},{createMemberSessionTransactionalStore},{createMemberSessionIsolatedGateway}]=await Promise.all([
  import('node:fs'),import('node:os'),import('node:path'),import('../testing/transactionalScopeSqlite.mjs'),
  import('../base44/shared/memberSessionTransactionalStore.mjs'),import('../base44/shared/memberSessionIsolatedGateway.mjs'),
 ]);
 const dir=mkdtempSync(join(tmpdir(),'rh-browser-native-')),raw=openTransactionalScopeSqlite(join(dir,'fixtures.sqlite'));
 const host=await browser.newContext({viewport:{width:360,height:720}});
 const member=await browser.newContext({viewport:{width:390,height:800}});
 try{
  const time=Date.now(), scope={tenantId:'practice',clubId:'practice',rehearsalId:'private',season:'2027',mode:'yellow'};
  const f={tenant_id:'practice',club_id:'practice'};
  const store=createMemberSessionTransactionalStore(raw,{clock:()=>time});
  store.initialize(scope,{
   accounts:{host:{role:'host',active:true,canManageGuests:true,canManageBookings:true},member:{role:'member',active:true}},
   guestConfig:{'fixture-session':{
    policy:{...f,activity_id:'fixture-session',approved:true,guests_enabled:true,require_approval:true,require_waiver:true,require_code:true,
     require_privacy:true,require_cancellation_consent:true,allowed_experience_levels:['experienced']},
    link:{...f,id:'guest-link',activity_id:'fixture-session',active:true,starts_at:time+600000,venue_id:'hall',
     capacity:18,fee_minor:0,currency:'EUR',payment_method:'none',capacity_owner:'shared_session_ledger',shared_capacity_verified:true},
    requests:[{...f,id:'guest-request',status:'pending_approval',experience_level:'experienced',requested_activity_id:'fixture-session',
     full_name:'Practice guest',request_token:'private-token',email:'private@example.test',medical_note:'private health'}],
   }},
   members:{member:{person:{id:'member',tenant_id:'practice',full_name:'Demo Player'},
    access:{...f,id:'m-access',user_id:'member',person_id:'member',status:'active',relationship_type:'member',permission_bundle:'member'},
    membership:{...f,id:'m-membership',membership_season:'2027',person_id:'member',membership_status:'paid_active',relationship_type:'member'}}},
   groups:[{...scope,id:'group',active:true,personIds:[]}],
   sessions:[{...scope,id:'fixture-session',title:'Monday practice',venueId:'hall',hostUserId:'host',invitationGroupId:'group',active:true,status:'registration_open',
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
  await expect(h.getByText('One-off invitation',{exact:true})).toBeVisible();
  await expect(h.getByText('Invite an eligible club member to this session only. Their regular subgroup stays unchanged.',{exact:true})).toBeVisible();
  await h.getByLabel('Find a club member').selectOption({label:'Demo Player'});
  await h.getByRole('button',{name:'Invite once',exact:true}).click();
  await expect(h.getByRole('status')).toContainText('Invitation added');
  await m.getByRole('button',{name:'Refresh'}).click();
  await m.getByRole('button',{name:'Accept',exact:true}).click();
  await expect(m.getByText('Booked',{exact:true})).toBeVisible();
  await expect(m.getByText('1 of 18 booked',{exact:true})).toBeVisible();
  await h.getByRole('button',{name:'Refresh'}).click();
  await h.getByLabel('Attendance for Demo Player').selectOption('present');
  await expect(h.getByRole('status')).toContainText('Attendance saved');
  await expect(h.getByLabel('Attendance for Demo Player')).toHaveValue('present');
  await m.getByRole('button',{name:'Refresh'}).click();
  await expect(m.getByText('Booked',{exact:true})).toBeVisible();
  await expect(m.getByText('1 of 18 booked',{exact:true})).toBeVisible();
  await expect(m.getByLabel('Attendance for Demo Player')).toHaveCount(0);
  await h.getByText('Message invitees',{exact:true}).click();
  await h.getByRole('combobox',{name:'Audience',exact:true}).selectOption({value:'booked'});
  await h.getByRole('textbox',{name:'Message',exact:true}).fill('Bring an extra paddle if you have one.');
  await h.getByRole('button',{name:'Queue in Comms Centre'}).click();
  await expect(h.getByText('1 queued for Comms Centre. Not sent.',{exact:true})).toBeVisible();
  await m.getByText('Session discussion',{exact:true}).click();
  await m.getByRole('textbox',{name:'Comment',exact:true}).fill('I can bring an extra paddle.');
  await m.getByRole('button',{name:'Post comment'}).click();
  await expect(m.getByText('I can bring an extra paddle.',{exact:true})).toBeVisible();
  await h.getByText('Session discussion',{exact:true}).click();
  await expect(h.getByText('I can bring an extra paddle.',{exact:true})).toBeVisible();
  await expect(h.getByText('Bring an extra paddle if you have one.',{exact:true})).toHaveCount(0);
  await h.getByText('Volunteer tasks',{exact:true}).click();
  await h.getByRole('textbox',{name:'Task name',exact:true}).fill('Set up the nets');
  await h.getByRole('button',{name:'Add volunteer task'}).click();
  await expect(h.getByText('Set up the nets',{exact:true})).toBeVisible();
  await m.getByText('Volunteer tasks',{exact:true}).click();
  await m.getByRole('button',{name:'Volunteer',exact:true}).click();
  await expect(m.getByText('1 of 1 places filled · You volunteered',{exact:true})).toBeVisible();
  await h.getByRole('button',{name:'Refresh tasks'}).click();
  await expect(h.getByText('Volunteers: Demo Player',{exact:true})).toBeVisible();
  await h.getByText('Guest requests',{exact:true}).click();
  await expect(h.getByText('Practice guest',{exact:true})).toBeVisible();
  await expect(h.getByText('private@example.test',{exact:true})).toHaveCount(0);
  await h.getByRole('button',{name:'Prepare guest review',exact:true}).click();
  await expect(h.getByText('Guest review prepared. No seat has been held and no invitation has been sent.',{exact:true})).toBeVisible();
  await expect(m.getByText('Guest requests',{exact:true})).toHaveCount(0);
  await h.getByRole('button',{name:'Refresh',exact:true}).click();
  await h.getByText('Cancel at member’s request',{exact:true}).click();
  const confirm=h.getByRole('button',{name:'Record cancellation',exact:true});
  await expect(confirm).toBeDisabled();
  await h.getByRole('textbox',{name:'Cancellation reason',exact:true}).fill('Member asked by phone.');
  await h.getByRole('checkbox',{name:'The member asked me to cancel',exact:true}).check();
  await confirm.click();
  await expect(h.getByText('0 of 18 booked · 0 waiting',{exact:true})).toBeVisible();
  await m.getByRole('button',{name:'Refresh',exact:true}).click();
  await expect(m.getByText('Cancelled',{exact:true})).toBeVisible();
  await expect(m.getByText('0 of 18 booked',{exact:true})).toBeVisible();
  await expect(m.getByText('Member asked by phone.',{exact:true})).toHaveCount(0);
  expect(await h.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
 }finally{
  await host.close();await member.close();raw.close();rmSync(dir,{recursive:true,force:true});
 }
});

for(const late of [false,true])test('paid browser flow: '+(late?'late cancellation cannot be refunded':'host can request manual review'),async({browser})=>{
 const [{mkdtempSync,rmSync},{tmpdir},{join},{openTransactionalScopeSqlite},{createMemberSessionTransactionalStore},
  {createMemberSessionIsolatedGateway},{createMemberSessionCheckout,createSumUpMemberCheckoutTransport},{createMemberSessionPaymentSettlement}]=await Promise.all([
  import('node:fs'),import('node:os'),import('node:path'),import('../testing/transactionalScopeSqlite.mjs'),
  import('../base44/shared/memberSessionTransactionalStore.mjs'),import('../base44/shared/memberSessionIsolatedGateway.mjs'),
  import('../base44/shared/memberSessionCheckout.mjs'),import('../base44/shared/memberSessionPaymentSettlement.mjs'),
 ]);
 const dir=mkdtempSync(join(tmpdir(),'rh-paid-browser-')),raw=openTransactionalScopeSqlite(join(dir,'fixture.sqlite'));
 const hc=await browser.newContext({viewport:{width:360,height:720}});
 const mc=await browser.newContext({viewport:{width:390,height:800}});
 try{
  const time=Date.now(), scope={tenantId:'practice',clubId:'practice',rehearsalId:'private',season:'2027',mode:'yellow'};
  const f={tenant_id:'practice',club_id:'practice'}, clock=()=>time;
  const store=createMemberSessionTransactionalStore(raw,{clock,uuid:()=> 'payment-test'});
  store.initialize(scope,{
   accounts:{host:{role:'host',active:true,canRefundSession:true},member:{role:'member',active:true}},
   members:{member:{person:{id:'member',tenant_id:'practice',full_name:'Demo Player'},
    access:{...f,id:'m-access',user_id:'member',person_id:'member',status:'active',relationship_type:'member',permission_bundle:'member'},
    membership:{...f,id:'m-membership',membership_season:'2027',person_id:'member',membership_status:'paid_active',relationship_type:'member'}}},
   groups:[{...scope,id:'group',active:true,personIds:['member']}],
   merchant:{...scope,provider:'sumup',merchantAccountId:'merchant',credentialSecretName:'TEST_ONLY'},
   sessions:[{...scope,id:'fixture-session',title:'Monday paid practice',hostUserId:'host',invitationGroupId:'group',active:true,status:'registration_open',
    startsAt:time+(late?1:25)*3600000,updatedAt:time-2000,capacity:18,feeMinor:550,currency:'EUR',holdMs:180000,
    rows:{member:{personId:'member',status:'invited'}},outbox:[],processed:[],queueSequence:0,revision:0}],
  });
  const url='https://checkout.sumup.com/pay/private-token';
  const proof={id:'checkout-id',checkout_reference:'test-reference',merchant_code:'merchant',amount:5.5,currency:'EUR',status:'PENDING',hosted_checkout_url:url};
  let creations=0, recoveries=0;
  const createProviderCheckout=createSumUpMemberCheckoutTransport({
   readSecret:async()=> 'synthetic-only',clock,fetchImpl:async(providerUrl,request)=>{
    expect(providerUrl).toBe('https://api.sumup.com/v0.1/checkouts');
    const posted=JSON.parse(request.body);
    expect(posted.checkout_reference).toBe(proof.checkout_reference);
    expect(posted.valid_until).toBe(new Date(time+180000).toISOString());
    proof.valid_until=posted.valid_until;
    creations++;
    throw Error('Simulated lost provider response');
   }
  });
  const startCheckout=createMemberSessionCheckout({repository:store.checkoutRepository,resolveAccount:store.resolveAccount,
   trustedReturnOrigin:'https://yellow.example.test',redirectUrl:'https://yellow.example.test/app/play',clock,
   makeReference:()=> 'test-reference',lookupByReference:async()=>{recoveries++;return [proof]},
   createCheckout:createProviderCheckout});
  const settle=createMemberSessionPaymentSettlement({loadCheckout:store.loadCheckout,commit:store.commitSettlement,
   resolveAccount:store.resolveAccount,clock,retrievePayment:async()=>({provider:'sumup',merchantAccountId:'merchant',normalizedStatus:'paid',
    transactionId:'verified-ref',raw:{...proof,status:'PAID'}})});
  for(const [context,accountId] of [[hc,'host'],[mc,'member']]){
   const gateway=createMemberSessionIsolatedGateway({scope,clock,store,startCheckout,
    authenticate:async()=>({authenticated:true,accountId,tenantId:scope.tenantId,clubId:scope.clubId})});
   await context.route('**/__yellow_session_role_gateway__',async route=>{
    const incoming=route.request(), res=await gateway(new Request(incoming.url(),{method:'POST',body:incoming.postData()}));
    await route.fulfill({status:res.status,contentType:'application/json',body:await res.text()});
   });
   await context.route('https://checkout.sumup.com/**',r=>r.abort());
  }
  const h=await hc.newPage(),m=await mc.newPage();
  await Promise.all([h.goto('/e2e/nativeSessionResponsesHarness.html?role=host'),m.goto('/e2e/nativeSessionResponsesHarness.html?role=member')]);
  await m.getByRole('button',{name:'Accept',exact:true}).click();
  await expect(m.getByRole('status')).toContainText('Your place is held, but the payment page could not open.');
  await m.getByRole('button',{name:'Get payment link'}).click();
  await expect(m.getByRole('link',{name:'Open SumUp checkout'})).toHaveAttribute('href',url);
  expect(creations).toBe(1);expect(recoveries).toBe(1);
  await expect(m.getByText('Booked & paid · 1 of 18 booked',{exact:true})).toHaveCount(0);
  expect((await settle(scope,'payment-test')).status).toBe('booking_confirmed');
  await m.getByRole('button',{name:'Check payment status'}).click();
  await expect(m.getByText('Booked & paid',{exact:true})).toBeVisible();
  await expect(m.getByText('1 of 18 booked',{exact:true})).toBeVisible();
  await m.getByRole('button',{name:'Cancel booking',exact:true}).click();
  await m.getByRole('button',{name:'Confirm cancellation'}).click();
  await expect(m.getByText('Cancelled',{exact:true})).toBeVisible();
  await expect(m.getByText('0 of 18 booked',{exact:true})).toBeVisible();
  await h.getByRole('button',{name:'Refresh'}).click();
  if(late){
   await expect(h.getByText('No refund: cancelled within 24 hours')).toBeVisible();
   await expect(m.getByText('No refund: cancelled within 24 hours')).toBeVisible();
   await expect(h.getByRole('button',{name:'Request manual refund review'})).toHaveCount(0);
  }else{
   await h.getByRole('button',{name:'Request manual refund review'}).click();
   await expect(h.getByText('Manual refund review requested',{exact:true})).toBeVisible();
   await expect(m.getByRole('button',{name:'Request manual refund review'})).toHaveCount(0);
  }
  await h.getByText('Attendance and payment summary',{exact:true}).click();
  await expect(h.getByText('Verified payments: 1',{exact:true})).toBeVisible();
  await expect(h.getByText('Paid cancellations: 1',{exact:true})).toBeVisible();
  expect((await store.loadCheckout(scope,'payment-test')).payment.status).toBe('paid');
 }finally{
  await hc.close();await mc.close();raw.close();rmSync(dir,{recursive:true,force:true});
 }
});
