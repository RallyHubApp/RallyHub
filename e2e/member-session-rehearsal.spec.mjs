import {test,expect} from '@playwright/test';
import {capacityView,changeSession} from '../src/lib/ccc/memberSessionJourney.mjs';
import {planMemberNotices} from '../src/lib/ccc/memberSessionReadModel.mjs';
import {createRehearsalBookingService} from '../src/lib/ccc/memberSessionRehearsalService.mjs';
const actor=(personId)=>({type:'member',personId,tenantId:'rehearsal',clubId:'clare'});
const users=Array.from({length:21},(_,i)=>'p'+i);
const start=5000;
function command(s,type,personId,opts={}){
 return {tenantId:s.tenantId,clubId:s.clubId,sessionId:s.id,personId,type,now:100,
   operationId:[type,personId,s.revision].join('-'),expectedRevision:s.revision,
   actor:['open_invitations','verified_payment'].includes(type)?{type:'service'}:actor(personId),...opts};
}
const go=(s,type,p,opts)=>changeSession(s,command(s,type,p,opts));
const seed=(id,title,people=users)=>go({id,title,tenantId:'rehearsal',clubId:'clare',rehearsalId:'private-fixture',labels:Object.fromEntries(users.map(id=>[id,'Test member '+id])),capacity:18,feeMinor:700,currency:'EUR',holdMs:500,startsAt:start,eligiblePersonIds:people,rows:{},outbox:[],processed:[],queueSequence:0,revision:0},'open_invitations',null);
const title='St Joseph’s · Monday 7pm';
const routePath='/e2e/memberSessionRehearsal.html';
function fixture(){
 let s=seed('mon7',title);
 const pay=(s,id,opts={})=>go(s,'verified_payment',id,{reference:'test-'+id,paymentOperationId:s.rows[id].acceptOperationId,amountMinor:700,currency:'EUR',...opts});
 for(let i=0;i<17;i++){s=go(s,'accept','p'+i);s=pay(s,'p'+i);}
 const sessions=[s,seed('mon830','St Joseph’s · Monday 8:30pm',['p20']),seed('wed7','Ennistymon · Wednesday 7pm',['p17','p18']),seed('wed8','Ennistymon · Wednesday 8pm',['p17','p18'])];
 const known=users.map(personId=>({personId,userId:'test-'+personId,tenantId:'rehearsal',clubId:'clare',active:true,verified:true}));
 const callCount={snapshot:0,respond:0};
 const grant=(role,p)=>({mode:'yellow',tenantId:'rehearsal',clubId:'clare',rehearsalId:'private-fixture',role,accountId:'test-'+(p||role),personId:p});
 const service=createRehearsalBookingService({clock:()=>100,resolveGrant:async token=>token, repository:{
   purpose:'isolated-rehearsal',list:async()=>structuredClone(sessions),
   get:async(_,id)=>structuredClone(sessions.find(s=>s.id===id)),
   compareAndSwap:async(_,id,revision,next)=>{const i=sessions.findIndex(s=>s.id===id);
     if(i<0||sessions[i].revision!==revision)return false;
     sessions[i]=structuredClone(next);return true;}
 }});
 return {sessions,notices:()=>planMemberNotices(sessions[0],known),callCount,
  async context(browser,role,p,viewport){
   const ctx=await browser.newContext({viewport});
   await ctx.route('**/__journey4_rehearsal/*',async r=>{
     const action=new URL(r.request().url()).pathname.split('/').pop();
     const account=grant(role,p);
     try{
       if(action==='snapshot'){callCount.snapshot++;return r.fulfill({json:await service.snapshot(account)});}
       if(action!=='respond'||role!=='member')return r.fulfill({status:403,json:{}});
       callCount.respond++;
       const body=r.request().postDataJSON();
       if(body.type==='pay'){
         const s=sessions.find(s=>s.id===body.id&&s.eligiblePersonIds.includes(p));
         if(!s||s.revision!==body.revision)return r.fulfill({status:409,json:{}});
         await service.simulatePaidCheckout(grant('fixture_service'),{id:s.id,personId:p,reference:'test-'+p,
           paymentOperationId:s.rows[p].acceptOperationId,amountMinor:700,currency:'EUR'});
         return r.fulfill({json:await service.snapshot(account)});
       }
       return r.fulfill({json:await service.respond(account,body)});
     }catch(e){return r.fulfill({status:e.status||409,json:{}});}
   });
   const page=await ctx.newPage();await page.goto(role==='admin'?routePath+'?view=command-centre':routePath);return page;
  }
 };
}

const card=(p,name=title)=>p.getByRole('article').filter({has:p.getByRole('heading',{name,exact:true})});
const focus=page=>page.evaluate(()=>window.dispatchEvent(new Event('focus')));
test('member and admin share capacity and vacancy state, with no background polling',async({browser})=>{
 const f=fixture();
 const admin=await f.context(browser,'admin',null,{width:1250,height:850});
 const member=await f.context(browser,'member','p17',{width:390,height:844});
 const waiting=await f.context(browser,'member','p18',{width:390,height:844});
 await expect(admin.getByRole('heading',{name:'Club Command Centre',exact:true})).toBeVisible();
 await expect(member.getByRole('heading',{name:'My Sessions'})).toBeVisible();
 const denied=await f.context(browser,'member','p17',{width:390,height:844});
 await denied.goto(routePath+'?view=command-centre');
 await expect(denied.getByRole('alert')).toContainText('unavailable for this account');
 await expect(denied.getByText('Test member p0')).toHaveCount(0);
 await expect(member.getByText('Ennistymon · Wednesday 7pm')).toBeVisible();
 await expect(member.getByText('Ennistymon · Wednesday 8pm')).toBeVisible();
 await expect(member.getByText('St Joseph’s · Monday 8:30pm')).toHaveCount(0);
 await expect(member.getByText('Test member p0')).toHaveCount(0);
 await card(member).getByRole('button',{name:'Book and pay'}).click();
 await expect(card(member).getByText('Payment required')).toBeVisible();
 await focus(admin);await expect(card(admin).getByText('17 of 18 booked · 1 reserved · 0 waiting')).toBeVisible();
 expect(f.notices().filter(n=>n.event==='confirmed'&&n.recipients[0]==='test-p17')).toHaveLength(0);
 await card(member).getByRole('button',{name:'Complete test payment'}).click();
 await expect(card(member).getByText('18 of 18 booked · 0 reserved · 0 waiting')).toBeVisible();
 await focus(waiting); await expect(card(waiting).getByText('18 of 18 booked · 0 reserved · 0 waiting')).toBeVisible();
 await card(waiting).getByRole('button',{name:'Join waiting list'}).click();
 await expect(card(waiting).getByText('On waiting list')).toBeVisible();
 await focus(member); await expect(card(member).getByText('18 of 18 booked · 0 reserved · 1 waiting')).toBeVisible();
 await card(member).getByRole('button',{name:'Cancel booking'}).click();
 await expect(card(member).getByText('Cancelled',{exact:true})).toBeVisible();
 await focus(waiting);await expect(card(waiting).getByRole('button',{name:'Claim place'})).toBeVisible();
 await focus(admin);await expect(card(admin).getByText('17 of 18 booked · 1 reserved · 0 waiting')).toBeVisible();
 expect(f.notices().filter(n=>n.event==='promoted').map(n=>n.recipients)).toEqual([['test-p18']]);
 expect(f.callCount.respond).toBe(4);
 expect(f.callCount.snapshot).toBeLessThan(15);
});
test('two member sessions racing for the last place cannot create two holds',async({browser})=>{
 const f=fixture(), viewport={width:390,height:844};
 const one=await f.context(browser,'member','p17',viewport), two=await f.context(browser,'member','p18',viewport);
 await expect(card(one).getByText('17 of 18 booked · 0 reserved · 0 waiting')).toBeVisible();
 await expect(card(two).getByText('17 of 18 booked · 0 reserved · 0 waiting')).toBeVisible();
 await Promise.all([one,two].map(p=>card(p).getByRole('button',{name:'Book and pay'}).click()));
 await expect.poll(()=>['p17','p18'].filter(p=>f.sessions[0].rows[p].status==='payment_due').length).toBe(1);
 const [winner,loser]=f.sessions[0].rows.p17.status==='payment_due'?[one,two]:[two,one];
 await expect(card(winner).getByText('Payment required')).toBeVisible();
 await expect(loser.getByRole('status')).toContainText('The session changed');
 await card(loser).getByRole('button',{name:'Join waiting list'}).click();
 await expect(card(loser).getByText('On waiting list')).toBeVisible();
 await expect(card(loser).getByText('17 of 18 booked · 1 reserved · 1 waiting')).toBeVisible();
});

test('Yellow admin opens two dummy player tabs on one saved fixture with no further login',async({browser})=>{
 const context=await browser.newContext({viewport:{width:1024,height:810}});
 const admin=await context.newPage();await admin.goto('/e2e/yellowBookingBrowserHarness.html');
 await admin.getByRole('button',{name:'Start booking rehearsal'}).click();
 const oneP=admin.waitForEvent('popup');await admin.getByRole('link',{name:'Open dummy player 1'}).click();const one=await oneP;
 const twoP=admin.waitForEvent('popup');await admin.getByRole('link',{name:'Open dummy player 2'}).click();const two=await twoP;
 await one.setViewportSize({width:390,height:844});await two.setViewportSize({width:390,height:844});
 const matching=admin.getByRole('region',{name:'Session group preview'});
 await matching.getByRole('button',{name:'Compare practice invite lists'}).click();
 for(const [label,value] of [['Source sessions','2'],['Matched people','2'],['Needs review','1'],['Repeat invites counted once','1']]){
  await expect(matching.getByText(label,{exact:true}).locator('..').locator('dd')).toHaveText(value);
 }
 await expect(one.getByRole('region',{name:'Session group preview'})).toHaveCount(0);
 await expect(two.getByRole('button',{name:'Compare practice invite lists'})).toHaveCount(0);
 await admin.setViewportSize({width:390,height:844});
 await expect(matching.getByText('Matched people',{exact:true})).toBeVisible();
 expect(await admin.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 await expect(one.getByRole('heading',{name:'My Sessions · Yellow rehearsal'})).toBeVisible();
 await expect(one.getByText('Ennistymon · Wednesday 7pm')).toBeVisible();
 await expect(one.getByText('St Joseph’s · Monday 8:30pm')).toHaveCount(0);
 await expect(one.getByText('Rehearsal player 1 · Booked')).toHaveCount(0);
 await expect(two.getByText('Ennistymon · Wednesday 8pm')).toBeVisible();
 await expect(two.getByText('St Joseph’s · Monday 8:30pm')).toHaveCount(0);
 await card(one,'Ennistymon · Wednesday 7pm').getByRole('button',{name:'Book place'}).click();
 await expect(card(admin,'Ennistymon · Wednesday 7pm').getByText('1 of 18 booked')).toBeVisible();
 await expect(card(admin,'Ennistymon · Wednesday 8pm').getByText('0 of 18 booked')).toBeVisible();

 await card(one).getByRole('button',{name:'Book and pay'}).click();
 await expect(card(admin).getByText('17 of 18 booked · 1 reserved · 0 waiting')).toBeVisible();
 await card(one).getByRole('button',{name:'Complete test payment'}).click();
 await expect(card(two).getByText('18 of 18 booked · 0 reserved · 0 waiting')).toBeVisible();
 await card(two).getByRole('button',{name:'Join waiting list'}).click();
 await expect(card(admin).getByText('18 of 18 booked · 0 reserved · 1 waiting')).toBeVisible();
 await card(one).getByRole('button',{name:'Cancel booking'}).click();
 await expect(card(two).getByRole('button',{name:'Claim place'})).toBeVisible();
 await expect(card(admin).getByText('Dummy player 2 · Place offered')).toBeVisible();
 const other=await browser.newContext();const forwarded=await other.newPage();await forwarded.goto(two.url());
 await expect(forwarded.getByRole('status')).toContainText('same browser profile');
});

test('Yellow admin can rerun weekly practice invitations across refresh; dummy players see no scan',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const admin=await context.newPage();await admin.goto('/e2e/yellowBookingBrowserHarness.html');
 const scan=admin.getByRole('region',{name:'Weekly invitation rehearsal'});
 await expect(scan).toHaveCount(0);
 await admin.getByRole('button',{name:'Start booking rehearsal'}).click();
 const popup=admin.waitForEvent('popup');await admin.getByRole('link',{name:'Open dummy player 1'}).click();
 const player=await popup;
 const run=scan.getByRole('button',{name:'Run practice invite scan'});
 const count=(label)=>scan.getByText(label,{exact:true}).locator('..').locator('dd');
 await run.click();
 await expect(count('Eligible invitations')).toHaveText('24');
 await expect(count('Simulated this run')).toHaveText('24');
 await expect(count('Already simulated')).toHaveText('0');
 await admin.reload();
 await run.click();
 await expect(count('Eligible invitations')).toHaveText('24');
 await expect(count('Simulated this run')).toHaveText('0');
 await expect(count('Already simulated')).toHaveText('24');
 await expect(scan.getByText('fictional:',{exact:false})).toHaveCount(0);
 await expect(player.getByRole('region',{name:'Weekly invitation rehearsal'})).toHaveCount(0);
 await expect(player.getByRole('button',{name:'Run practice invite scan'})).toHaveCount(0);
});

test('Yellow subgroup edits and undo update both shared session cards without deleting a booking',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const admin=await context.newPage();await admin.goto('/e2e/yellowBookingBrowserHarness.html');
 await admin.getByRole('button',{name:'Start booking rehearsal'}).click();
 const popup=admin.waitForEvent('popup');await admin.getByRole('link',{name:'Open dummy player 1'}).click();
 const player=await popup;
 const editor=admin.getByRole('region',{name:'Practice subgroup editor'});
 const wed7=card(player,'Ennistymon · Wednesday 7pm'),wed8=card(player,'Ennistymon · Wednesday 8pm');
 await wed7.getByRole('button',{name:'Book place'}).click();
 await expect(wed7.getByText('Booked',{exact:true})).toBeVisible();
 await editor.getByLabel('Session group').selectOption('ennistymon');
 await editor.getByLabel('Find a practice member').fill('dummy player 1');
 await editor.getByRole('button',{name:'Remove Dummy player 1'}).click();
 await editor.getByRole('button',{name:'Keep as is'}).click();
 await expect(wed8).toBeVisible();
 await editor.getByRole('button',{name:'Remove Dummy player 1'}).click();
 await editor.getByRole('button',{name:'Confirm subgroup change'}).click();
 await expect(wed8).toHaveCount(0);await expect(wed7.getByRole('button',{name:'Cancel booking'})).toBeVisible();
 await expect(editor.getByText('Dummy player 1 removed.')).toBeVisible();
 await admin.reload();await editor.getByLabel('Session group').selectOption('ennistymon');
 await editor.getByRole('button',{name:'Undo last change'}).click();
 await editor.getByRole('button',{name:'Confirm subgroup change'}).click();
 await expect(wed8).toBeVisible();
 await expect(wed7.getByText('Booked',{exact:true})).toBeVisible();
 await expect(editor.getByText('Undid last change: Dummy player 1 added.')).toBeVisible();
 await editor.getByLabel('Session group').selectOption('shannon');
 await editor.getByLabel('Find a practice member').fill('dummy player 1');
 await editor.getByRole('button',{name:'Add Dummy player 1'}).click();
 await editor.getByRole('button',{name:'Confirm subgroup change'}).click();
 await expect(card(player,'Shannon · Tuesday').getByRole('button',{name:'Book place'})).toBeVisible();
 await expect(player.getByRole('region',{name:'Practice subgroup editor'})).toHaveCount(0);
 await context.close();
});

test('Yellow clock expires an unclaimed offer and gives it to the next waiting member',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const admin=await context.newPage();await admin.goto('/e2e/yellowBookingBrowserHarness.html');
 try{
  await admin.getByRole('button',{name:'Start booking rehearsal'}).click();
  async function player(n){
   const event=admin.waitForEvent('popup');await admin.getByRole('link',{name:'Open dummy player '+n}).click();return event;
  }
  const one=await player(1), two=await player(2), three=await player(3);
  const a=card(one), b=card(two), c=card(three);
  const editor=admin.getByRole('region',{name:'Practice subgroup editor'});
  await editor.getByLabel('Find a practice member').fill('dummy player 3');
  await editor.getByRole('button',{name:'Add Dummy player 3'}).click();
  await editor.getByRole('button',{name:'Confirm subgroup change'}).click();
  await a.getByRole('button',{name:'Book and pay'}).click();
  await a.getByRole('button',{name:'Complete test payment'}).click();
  await b.getByRole('button',{name:'Join waiting list'}).click();
  await c.getByRole('button',{name:'Join waiting list'}).click();
  await a.getByRole('button',{name:'Cancel booking'}).click();
  await expect(b.getByRole('button',{name:'Claim place'})).toBeVisible();
  await expect(c.getByText('On waiting list')).toBeVisible();
  const clock=admin.getByRole('region',{name:'Waitlist timing rehearsal'});
  await clock.getByRole('button',{name:'Advance practice clock 3 minutes'}).click();
  await expect(clock.getByRole('status')).toContainText('1 offers expired · 1 places offered');
  await expect(b.getByText('Offer expired')).toBeVisible();
  await expect(c.getByRole('button',{name:'Claim place'})).toBeVisible();
  await expect(c.getByText('17 of 18 booked · 1 reserved · 0 waiting')).toBeVisible();
 } finally{await context.close();}
});

test('Yellow integrated practice shares booking, simulated confirmation and next place across host and dummy tabs',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const providerRequests=[];
 context.on('request',r=>{if(r.url().includes('sumup.com'))providerRequests.push(r.url());});
 try{
  const admin=await context.newPage();await admin.goto('/e2e/yellowBookingBrowserHarness.html');
  await admin.getByRole('button',{name:'Start booking rehearsal'}).click();
  await admin.getByRole('button',{name:'Open integrated host and player practice'}).click();
  async function player(n){const popup=admin.waitForEvent('popup');await admin.getByRole('link',{name:'Open dummy player '+n}).click();return popup;}
  const one=await player(1), two=await player(2);
  const a=one.getByRole('listitem').filter({hasText:title}),b=two.getByRole('listitem').filter({hasText:title});
  const host=admin.getByRole('region',{name:'Member booking roster'});
  await expect(a.getByText('Invited',{exact:true})).toBeVisible();
  await expect(host.getByRole('listitem').getByText('Dummy player 1',{exact:true})).toBeVisible();
  await a.getByRole('button',{name:'Accept',exact:true}).click();
  await expect(a.getByText('Payment due',{exact:true})).toBeVisible();
  await expect(a.getByText('Booked & paid',{exact:true})).toHaveCount(0);
  const comms=admin.getByRole('region',{name:'Comms Centre practice confirmations'});
  const ownNotices=one.getByRole('region',{name:'My practice confirmations'});
  const otherNotices=two.getByRole('region',{name:'My practice confirmations'});
  await expect(comms.getByText('No practice confirmations yet.')).toBeVisible();
  await expect(ownNotices.getByText('No practice confirmations yet.')).toBeVisible();
  await a.getByRole('button',{name:'Complete practice payment'}).click();
  await expect(a.getByText('Booked & paid',{exact:true})).toBeVisible();
  await expect(a.getByText('Practice payment confirmed. No money moved.')).toBeVisible();
  await expect(a.getByText(/Practice payment receipt · €7.00/)).toBeVisible();
  await expect(comms.getByText('Queued',{exact:true})).toBeVisible();
  await expect(comms.getByText('To: Dummy player 1')).toBeVisible();
  await expect(ownNotices.getByText('No practice confirmations yet.')).toBeVisible();
  await comms.getByRole('button',{name:'Simulate confirmation delivery'}).click();
  await expect(comms.getByText('1 simulated · 0 no longer due')).toBeVisible();
  await expect(ownNotices.getByText('Practice receipt · €7.00')).toBeVisible();
  await expect(otherNotices.getByText('No practice confirmations yet.')).toBeVisible();
  await comms.getByRole('button',{name:'Simulate confirmation delivery'}).click();
  await expect(comms.getByText('0 simulated · 0 no longer due')).toBeVisible();
  await expect(ownNotices.getByRole('listitem')).toHaveCount(1);
  await b.getByRole('button',{name:'Accept',exact:true}).click();
  await expect(b.getByText('Waitlisted',{exact:true})).toBeVisible();
  await a.getByRole('button',{name:'Cancel booking'}).click();
  await a.getByRole('button',{name:'Confirm cancellation'}).click();
  await expect(b.getByText('Place offered',{exact:true})).toBeVisible();
  await expect(host.getByText('Place offered',{exact:true})).toBeVisible();
  await admin.reload();await expect(host.getByText('Place offered',{exact:true})).toBeVisible();
  await expect(two.getByText('Rehearsal player 1',{exact:true})).toHaveCount(0);
  for(const [page,width] of [[one,360],[two,768],[admin,1440]]){
   await page.setViewportSize({width,height:844});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(providerRequests).toEqual([]);
 }finally{await context.close();}
});

test('Yellow super admin changes bookings and waiting list without faking payment',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 try{
  const admin=await context.newPage();await admin.goto('/e2e/yellowBookingBrowserHarness.html');
  await admin.getByRole('button',{name:'Start booking rehearsal'}).click();
  await admin.getByRole('button',{name:'Open integrated host and player practice'}).click();
  const popup=admin.waitForEvent('popup');await admin.getByRole('link',{name:'Open dummy player 1'}).click();const player=await popup;
  const session=player.getByRole('listitem').filter({hasText:title});
  await admin.getByText('Booking overrides',{exact:true}).click();
  const host=admin.getByRole('region',{name:'Member booking roster'});
  await host.getByLabel('Member for override').selectOption({label:'Dummy player 1'});
  async function change(decision){
   await host.getByLabel('Override action').selectOption(decision);
   await host.getByLabel('Internal reason').fill('Requested by practice member');
   await host.getByRole('button',{name:'Save booking override'}).click();
   await expect(host.getByText('Override saved.')).toBeVisible();
  }
  await change('add_to_waitlist');await expect(session.getByText('Waitlisted',{exact:true})).toBeVisible();
  await change('remove_from_waitlist');await expect(session.getByText('Declined',{exact:true})).toBeVisible();
  await change('book_without_payment');await expect(session.getByText('Booked',{exact:true})).toBeVisible();
  await expect(session.getByText('Booked by an organiser. No payment required.')).toBeVisible();
  await expect(session.getByText(/payment receipt/i)).toHaveCount(0);
  const comms=admin.getByRole('region',{name:'Comms Centre practice confirmations'});
  await expect(comms.getByText('Booked · payment waived')).toBeVisible();
  await expect(comms.getByText(/Practice receipt/)).toHaveCount(0);
  await comms.getByRole('button',{name:'Simulate confirmation delivery'}).click();
  await expect(player.getByRole('region',{name:'My practice confirmations'}).getByText('Booked · payment waived')).toBeVisible();
  await change('decline');await expect(session.getByText('Declined',{exact:true})).toBeVisible();
  await expect(player.getByText('Booking overrides')).toHaveCount(0);
 }finally{await context.close();}
});

test('integrated host edits one shared subgroup; both session cards follow without deleting a booking',async({browser})=>{
 const context=await browser.newContext({viewport:{width:360,height:800}});
 try{
  const admin=await context.newPage();await admin.goto('/e2e/yellowBookingBrowserHarness.html');
  await admin.getByRole('button',{name:'Start booking rehearsal'}).click();
  await admin.getByRole('button',{name:'Open integrated host and player practice'}).click();
  const pop=admin.waitForEvent('popup');await admin.getByRole('link',{name:'Open dummy player 1'}).click();
  const player=await pop;
  const wed7=player.getByRole('listitem').filter({hasText:'Ennistymon · Wednesday 7pm'});
  const wed8=player.getByRole('listitem').filter({hasText:'Ennistymon · Wednesday 8pm'});
  await wed7.getByRole('button',{name:'Accept',exact:true}).click();
  await expect(wed7.getByText('Booked',{exact:true})).toBeVisible();
  await admin.getByRole('link',{name:'Session groups'}).click();
  const editor=admin.getByRole('region',{name:'Practice subgroup editor'});
  await editor.getByLabel('Session group').selectOption('ennistymon');
  await editor.getByLabel('Find a practice member').fill('dummy player 1');
  await editor.getByRole('button',{name:'Remove Dummy player 1'}).click();
  await editor.getByRole('button',{name:'Confirm subgroup change'}).click();
  await expect(wed8).toHaveCount(0);
  await expect(wed7.getByText('Booked',{exact:true})).toBeVisible();
  await expect(wed7.getByText('Your existing booking is still on record.')).toBeVisible();
  await admin.reload();await editor.getByLabel('Session group').selectOption('ennistymon');
  await editor.getByRole('button',{name:'Undo last change'}).click();
  await editor.getByRole('button',{name:'Confirm subgroup change'}).click();
  await expect(wed8.getByRole('button',{name:'Accept',exact:true})).toBeVisible();
  await expect(wed7.getByText('Your existing booking is still on record.')).toHaveCount(0);
  await expect(player.getByRole('region',{name:'Practice subgroup editor'})).toHaveCount(0);
  for(const w of [360,768,1440]){await admin.setViewportSize({width:w,height:800});expect(await admin.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);}
 }finally{await context.close();}
});

test('integrated weekly scan opens an invite only to the scheduled subgroup and does not repeat it',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 try{
  const admin=await context.newPage();await admin.goto('/e2e/yellowBookingBrowserHarness.html');
  await admin.getByRole('button',{name:'Start booking rehearsal'}).click();
  await admin.getByRole('button',{name:'Open integrated host and player practice'}).click();
  async function player(n){const popup=admin.waitForEvent('popup');await admin.getByRole('link',{name:'Open dummy player '+n}).click();return popup;}
  const one=await player(1), two=await player(2);
  const a=one.getByRole('listitem').filter({hasText:'Shannon · Tuesday'}), b=two.getByRole('listitem').filter({hasText:'Shannon · Tuesday'});
  const editor=admin.getByRole('region',{name:'Practice subgroup editor'});
  await editor.getByLabel('Session group').selectOption('shannon');
  await editor.getByLabel('Find a practice member').fill('dummy player 1');
  await editor.getByRole('button',{name:'Add Dummy player 1'}).click();
  await editor.getByRole('button',{name:'Confirm subgroup change'}).click();
  await expect(editor.getByText('Practice subgroup saved. No invitation sent.')).toBeVisible();
  await expect(a).toHaveCount(0);await expect(b).toHaveCount(0);
  const scheduler=admin.getByRole('region',{name:'Integrated weekly invitations'});
  const scan=scheduler.getByRole('button',{name:'Run integrated invite scan'});
  await scan.click();await expect(scheduler.getByRole('status')).toContainText('1 new invitations');
  await expect(a.getByRole('button',{name:'Accept',exact:true})).toBeVisible();
  await expect(b).toHaveCount(0);
  await scan.click();await expect(scheduler.getByRole('status')).toContainText('0 new invitations');
  const clock=admin.getByRole('region',{name:'Waitlist timing rehearsal'});
  await clock.getByRole('button',{name:'Advance practice clock 3 minutes'}).click();
  await expect(clock.getByRole('status')).toContainText('No messages sent');
  await scan.click();await expect(scheduler.getByRole('status')).toContainText('1 reminders prepared');
  await scan.click();await expect(scheduler.getByRole('status')).toContainText('0 reminders prepared');
  await a.getByRole('button',{name:'Accept',exact:true}).click();
  await expect(a.getByText('Booked',{exact:true})).toBeVisible();
 }finally{await context.close();}
});

test('integrated practice clock hands an expired offer to the next waiting member',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 try{
  const admin=await context.newPage();await admin.goto('/e2e/yellowBookingBrowserHarness.html');
  await admin.getByRole('button',{name:'Start booking rehearsal'}).click();
  await admin.getByRole('button',{name:'Open integrated host and player practice'}).click();
  const editor=admin.getByRole('region',{name:'Practice subgroup editor'});
  await editor.getByLabel('Find a practice member').fill('dummy player 3');
  await editor.getByRole('button',{name:'Add Dummy player 3'}).click();
  await editor.getByRole('button',{name:'Confirm subgroup change'}).click();
  async function player(n){const popup=admin.waitForEvent('popup');await admin.getByRole('link',{name:'Open dummy player '+n}).click();return popup;}
  const [one,two,three]=[await player(1),await player(2),await player(3)];
  const row=p=>p.getByRole('listitem').filter({hasText:title});
  const first=row(one), second=row(two), third=row(three);
  await first.getByRole('button',{name:'Accept',exact:true}).click();
  await first.getByRole('button',{name:'Complete practice payment'}).click();
  await expect(first.getByText('Booked & paid',{exact:true})).toBeVisible();
  for(const p of [second,third]){
   await p.getByRole('button',{name:'Accept',exact:true}).click();
   await expect(p.getByText('Waitlisted',{exact:true})).toBeVisible();
  }
  await first.getByRole('button',{name:'Cancel booking'}).click();
  await first.getByRole('button',{name:'Confirm cancellation'}).click();
  await expect(second.getByRole('button',{name:'Take the place'})).toBeVisible();
  const clock=admin.getByRole('region',{name:'Waitlist timing rehearsal'});
  await clock.getByRole('button',{name:'Advance practice clock 3 minutes'}).click();
  await expect(clock.getByRole('status')).toContainText('1 offers expired · 1 places offered');
  await expect(second.getByText('Offer expired',{exact:true})).toBeVisible();
  await expect(third.getByRole('button',{name:'Take the place'})).toBeVisible();
  if(process.env.YELLOW_VISUAL==='1'){
   for(const [page,width,key] of [[three,360,'member-phone'],[admin,768,'host-tablet'],[admin,1440,'host-desktop']]){
    await page.setViewportSize({width,height:960});
    await page.evaluate(()=>scrollTo(0,0));
    const nav=page.getByRole('navigation',{name:'Practice workspace'});
    await expect(nav).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({path:'/tmp/yellow-latest-'+key+'.jpg',type:'jpeg',quality:42});
   }
  }
 }finally{await context.close();}
});

test('My Club calendar opens the same eligible booking, keeps Directory separate, and never authorises a forwarded booking anchor',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 try{
  const admin=await context.newPage();await admin.goto('/e2e/yellowBookingBrowserHarness.html');
  await admin.getByRole('button',{name:'Start booking rehearsal'}).click();
  await admin.getByRole('button',{name:'Open integrated host and player practice'}).click();
  async function player(n){const pop=admin.waitForEvent('popup');await admin.getByRole('link',{name:'Open dummy player '+n}).click();return pop;}
  const one=await player(1), three=await player(3);
  const calendar=one.getByRole('group',{name:'Calendar source'});
  const book=one.getByRole('link',{name:'Open booking for Ennistymon · Wednesday 7pm'});
  await expect(calendar.getByRole('button',{name:'My Club'})).toHaveAttribute('aria-pressed','true');
  await book.click();
  const booking=one.locator('#booking-wed7');
  await expect(booking).toBeFocused();
  await booking.getByRole('button',{name:'Accept',exact:true}).click();
  await expect(booking.getByText('Booked',{exact:true})).toBeVisible();
  await expect(one.getByRole('group',{name:'Calendar item: Ennistymon · Wednesday 7pm'}).getByText('Booked',{exact:true})).toBeVisible();
  await calendar.getByRole('button',{name:'Directory Events'}).click();
  await expect(one.getByText('Practice Directory Open Day')).toBeVisible();
  await expect(book).toHaveCount(0);await expect(booking).toHaveCount(0);
  await one.getByLabel('Event date').fill('2027-01-04');
  await expect(one.getByText('Practice Directory Open Day')).toHaveCount(0);
  await one.getByRole('button',{name:'Clear filters'}).click();
  await expect(one.getByText('Practice Directory Open Day')).toBeVisible();
  await calendar.getByRole('button',{name:'My Club'}).click();
  await expect(book).toBeVisible();
  await three.goto(three.url().split('#')[0]+'#booking-wed7');
  await expect(three.getByRole('heading',{name:'Calendar',exact:true})).toBeVisible();
  await expect(three.locator('#booking-wed7')).toHaveCount(0);
  await expect(three.getByRole('link',{name:'Open booking for Ennistymon · Wednesday 7pm'})).toHaveCount(0);
 }finally{await context.close();}
});
