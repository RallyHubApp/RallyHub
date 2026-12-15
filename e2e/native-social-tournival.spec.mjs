import {test,expect} from '@playwright/test';
import {makeSocialTrialFixture,owner,allowed,stranger} from '../tests/fixtures/nativeSocialTrials.mjs';
const origin='http://127.0.0.1:5189';
const prepare=async (context,role,fixture,net,artwork=true)=>{
 await context.addInitScript(role=>window.localStorage.setItem('test-trial-account',role),role);
 await context.route(/^https?:\/\//,async route=>{
  const url=new URL(route.request().url());
  if(url.pathname.endsWith('_rallyhub-social-pickleball-medals.png')){
   if(!artwork)return route.abort();
   return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect width="300" height="100" fill="#cca155"/></svg>'});
  }
  if(url.origin!==origin){
   if(url.host==='fonts.googleapis.com')return route.fulfill({contentType:'text/css',body:''});
   net.push(url.origin);return route.abort();
  }
  if(url.pathname==='/__social_native_fixture'){
   const account=route.request().headers()['x-local-fixture-user'];
   const user=({owner,allowed,stranger,none:null})[account];
   const r=await fixture.handle({user,body:route.request().postDataJSON()});
   return route.fulfill({status:r.status,json:r.body});
  }
  if(url.pathname.startsWith('/social-tournival')){
   const response=await route.fetch({url:origin+'/e2e/socialTournivalNativeHarness.html'});
   return route.fulfill({response});
  }
  return route.continue();
 });
};

test('RallyHub Social Tournival admin and player views share all five waves, medals, and a clean scoped handoff',async ({page,context,browser})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:390,height:900});
 await page.goto('/social-tournival');
 await expect(page.getByAltText('RallyHub logo',{exact:true})).toBeVisible();
 await expect(page.getByAltText('Clare Pickleball logo',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await expect(page.getByRole('status').filter({hasText:'5 qualifying waves on 2 courts'})).toBeVisible();
 await page.getByRole('button',{name:'Create the draw',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Qualification draw',exact:true})).toBeVisible();
 for(let n=1;n<=5;n++)await expect(page.getByRole('button',{name:new RegExp('^Qualification '+n+'(?: · Up next)?$')})).toBeVisible();
 await expect(page.getByText(/^8 on court · 2 sitting out:/)).toBeVisible();
 await expect(page.getByText('Semi-finals · 2 matches · pairs to be decided')).toBeVisible();
 const a=page.getByTestId('social-draw-slot-0:0'), b=page.getByTestId('social-draw-slot-1:0');
 const swappedName=await b.innerText();
 await a.click();await b.click();
 await page.getByRole('button',{name:'Save draw changes',exact:true}).click();
 await expect(a).toContainText(swappedName.split('\n')[0]);
 await page.getByRole('button',{name:'Continue to live scoring',exact:true}).click();

 await expect(page.getByRole('heading',{name:'Qualification 1',exact:true})).toBeVisible();
 const privateHost=page.url();
 const preview=await Promise.all([context.waitForEvent('page'),page.getByRole('link',{name:'Open player preview',exact:true}).click()]).then(a=>a[0]);
 await expect(preview.getByAltText('RallyHub logo',{exact:true})).toBeVisible();
 await expect(preview.getByAltText('Clare Pickleball logo',{exact:true})).toHaveCount(0);
 await expect(preview.getByRole('combobox',{name:'Choose your name'})).toBeVisible();
 for(let i=0;i<7;i++){
  if(i===5){
   await expect(page.getByRole('heading',{name:'Semi-finals',exact:true})).toBeVisible();
   await expect(page.getByRole('region',{name:'Live scoring'}).getByText(/^8 on court · 2 sitting out:/)).toBeVisible();
  }
  if(i===6)await expect(page.getByRole('heading',{name:'Gold final and bronze playoff',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Start this wave',exact:true}).click();
  for(const c of [1,2]){
   await page.getByRole('spinbutton',{name:'Court '+c+' Team A score',exact:true}).fill('11');
   await page.getByRole('spinbutton',{name:'Court '+c+' Team B score',exact:true}).fill(i===0?'11':'7');
   if(i===0)await page.getByTestId('trial-court-'+c).getByLabel('Serving at the whistle').selectOption('B');
  }
  await page.getByRole('button',{name:'Save wave scores',exact:true}).click();
  if(i===4){
   await expect(page.getByRole('heading',{name:'Review knockout draft'})).toBeVisible();
   const x=page.getByTestId('social-knockout-slot-0:0'), y=page.getByTestId('social-knockout-slot-1:0');
   await x.click();await y.click();
   await page.getByRole('button',{name:'Save & publish knockouts'}).click();
  }
  if(i<6)await expect(page.getByRole('button',{name:'Start this wave',exact:true})).toBeVisible();
 }
 await expect(page.getByTestId('tournival-podium')).toBeVisible();
 await expect(preview.getByTestId('tournival-podium')).toBeVisible({timeout:18000});
 for(const screen of [page,preview]){
  const medals=screen.getByTestId('tournival-podium');
  await expect(medals.locator('img')).toHaveCount(0);
  for(const rank of [1,2,3]){
   const art=medals.locator('[data-medal-art-rank="'+rank+'"]');
   await expect(art).toHaveCount(2);
   await expect(art.first()).toHaveCSS('background-position-x',([0,50,100][rank-1])+'%');
   await expect(art.first()).toHaveCSS('background-size','300% 100%');
   await expect(art.first()).toHaveCSS('background-image',/_rallyhub-social-pickleball-medals\.png/);
  }
  await expect(medals).not.toContainText('Clare Pickleball');
 }
 page.on('dialog',dialog=>dialog.accept());
 await page.getByRole('textbox',{name:'Guest’s RallyHub email',exact:true}).fill('host@example.invalid');
 await page.getByRole('button',{name:'Create event-only host link',exact:true}).click();
 const guestHref=await page.getByRole('link',{name:'Open guest event as Super Admin',exact:true}).getAttribute('href');
 await expect(page.getByRole('button',{name:'Copy host link',exact:true})).toBeVisible();
 const guestContext=await browser.newContext();
 await prepare(guestContext,'allowed',f,net);
 const guest=await guestContext.newPage();
 await guest.goto(guestHref);
 await expect(guest.getByRole('textbox',{name:'Player names, one per line'})).toHaveValue('');
 await expect(guest.getByText('Host access is limited to this event.',{exact:true})).toBeVisible();
 await expect(guest.getByRole('button',{name:'Create event-only host link'})).toHaveCount(0);
 await guest.getByLabel('Player names, one per line').fill(Array.from({length:10},(_,i)=>'Guest '+(i+1)).join('\n'));
 await guest.getByRole('button',{name:'Create the draw',exact:true}).click();
 await expect(guest.getByRole('heading',{name:'Qualification draw',exact:true})).toBeVisible();
 const issued=guest.waitForResponse(r=>r.url().endsWith('/__social_native_fixture')&&r.request().postDataJSON().action==='issue_player');
 await guest.getByRole('button',{name:'Generate player link',exact:true}).click();
 const {playerToken}=await (await issued).json();
 const publicContext=await browser.newContext();
 await prepare(publicContext,'none',f,net);
 const publicPlayer=await publicContext.newPage();
 await publicPlayer.goto(origin+'/social-tournival/player/shared#'+playerToken);
 await expect(publicPlayer.getByRole('combobox',{name:'Choose your name'})).toBeVisible();
 await expect(publicPlayer.getByRole('option',{name:'Guest 1',exact:true})).toHaveCount(1);
 await expect(publicPlayer.getByRole('button',{name:'Start this wave',exact:true})).toHaveCount(0);
 await publicContext.close();
 await guest.goto(privateHost);
 await expect(guest.getByRole('alert')).toContainText('not available');
 const outsider=await browser.newContext();await prepare(outsider,'stranger',f,net);
 const wrong=await outsider.newPage();await wrong.goto(guestHref);await expect(wrong.getByRole('alert')).toContainText('not available');
 expect(net).toEqual([]);
 await outsider.close();await guestContext.close();
});

test('the starting host schedules three beeps, Start round, then the countdown and scores cue',async ({page,context})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:390,height:900});
 await page.addInitScript(()=>{
  window.testRoundAudio=[];
  Object.defineProperty(window,'AudioContext',{configurable:true,value:class {
   currentTime=0; state='running'; destination={};
   createOscillator(){return {frequency:{setValueAtTime(){}},connect(){},start(){window.testRoundAudio.push('beep');},stop(){}};}
   createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){}},connect(){}};}
  }});
  Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices:()=>[],cancel(){},resume(){},speak(u){window.testRoundAudio.push(u.text);}}});
 });
 await page.clock.install({time:new Date('2026-12-11T16:55:00Z')});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await page.getByRole('button',{name:'Create the draw',exact:true}).click();
 await page.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 await expect(page.getByRole('timer')).toContainText('10:00 · ready');
 await page.getByRole('button',{name:'Reduce next wave by one minute'}).click();
 await expect(page.getByRole('timer')).toContainText('9:00 · ready');
 await page.getByRole('button',{name:'Reset next wave'}).click();
 await expect(page.getByRole('timer')).toContainText('10:00 · ready');
 await page.getByLabel('Next unstarted wave (minutes)').fill('2');
 await page.getByRole('button',{name:'Start this wave',exact:true}).click();
 await expect(page.getByText('Wave started on all listed courts.',{exact:true})).toBeVisible();
 await expect(page.getByRole('timer')).toContainText('2 minutes on the courts');
 await page.clock.runFor(750);
 await expect.poll(()=>page.evaluate(()=>window.testRoundAudio)).toEqual(['beep','beep','beep','Start round.']);
 await page.getByRole('button',{name:'Increase active wave by one minute'}).click();
 await expect(page.getByRole('timer')).toContainText('3 minutes on the courts');
 await page.getByRole('button',{name:'Reduce active wave by one minute'}).click();
 await expect(page.getByRole('timer')).toContainText('2 minutes on the courts');
 await page.clock.runFor(120000);
 await expect(page.getByText('Time is up. Enter and save the scores.',{exact:true})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.testRoundAudio)).toEqual(['beep','beep','beep','Start round.','5','4','3','2','1','beep','beep','beep','End games.']);
 expect(net).toEqual([]);
});

test('Social seed order starts blank, requires each position, then survives reload separately from the roster',async({page,context})=>{
 const f=makeSocialTrialFixture(), net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:390,height:900});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await page.getByRole('button',{name:'Create the draw',exact:true}).click();
 const saved=JSON.parse([...f.rows.values()][0].state_json);
 await page.getByRole('button',{name:'Seed Order',exact:true}).click();
 await expect(page.getByText('0 of 10 seeds assigned.',{exact:false})).toBeVisible();
 const blend=page.getByRole('button',{name:'75% original seeds · 25% standings',exact:true});
 const confirm=page.getByRole('button',{name:'Confirm seed order',exact:true});
 await expect(blend).toBeDisabled();
 await expect(confirm).toBeDisabled();
 const names=['Sam','Alex','Billie','Casey','Dara','Ellis','Frankie','Jamie','Morgan','Riley'];
 await page.getByRole('button',{name:'Move Sam up',exact:true}).click();
 for(let i=0;i<names.length;i++)await page.getByRole('combobox',{name:'Seed position for '+names[i],exact:true}).selectOption(String(i+1));
 await expect(confirm).toBeEnabled();
 await confirm.click();
 await expect(blend).toBeEnabled();
 await blend.click();
 await expect(blend).toHaveAttribute('aria-pressed','true');
 const changed=JSON.parse([...f.rows.values()][0].state_json);
 expect(changed.originalSeedOrder.map(id=>changed.guests[id])).toEqual(names);
 expect(changed.waves).toEqual(saved.waves);
 expect(changed.ids).toEqual(saved.ids);
 await page.reload();
 await page.getByRole('button',{name:'Seed Order',exact:true}).click();
 await expect(blend).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('combobox',{name:'Seed position for Sam',exact:true})).toHaveValue('1');
 expect(net).toEqual([]);
});

test('straight final shows neutral gold and silver only in the same host and player podiums',async({page,context})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net,false);
 await page.setViewportSize({width:390,height:900});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await page.getByRole('combobox',{name:'Knockout',exact:true}).selectOption('2');
 await page.getByRole('button',{name:'Create the draw',exact:true}).click();
 await page.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 const preview=await Promise.all([context.waitForEvent('page'),page.getByRole('link',{name:'Open player preview',exact:true}).click()]).then(a=>a[0]);
 const score=async()=>{
  await page.getByRole('button',{name:'Start this wave',exact:true}).click();
  const scores=page.getByRole('spinbutton',{name:/Court \d Team [AB] score/});
  await expect(scores.first()).toBeVisible();
  const inputs=await scores.all();
  for(let i=0;i<inputs.length;i++)await inputs[i].fill(i%2?'6':'11');
  await page.getByRole('button',{name:'Save wave scores',exact:true}).click();
 };
 await score();
 page.on('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'End qualification & review knockouts'}).click();
 await page.getByRole('button',{name:'Save & publish knockouts'}).click();
 await expect(page.getByRole('heading',{name:'Final',exact:true})).toBeVisible();
 await expect(page.getByText(/^4 on court · 6 sitting out:/)).toBeVisible();
 await score();
 for(const screen of [page,preview]){
  const medals=screen.getByTestId('tournival-podium');
  await expect(medals).toBeVisible({timeout:18000});
  expect((await medals.locator('svg text').allTextContents()).sort()).toEqual(['1','1','2','2']);
  await expect(medals.getByRole('heading',{name:'Bronze',exact:true})).toHaveCount(0);
  await expect(medals.locator('img')).toHaveCount(0);
 }
 expect(net).toEqual([]);
});

test('Social mobile host can look back from an active wave without changing its state',async({page,context})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:390,height:900});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 const guide=page.getByRole('region',{name:'Host journey',exact:true});
 await expect(guide.getByRole('button',{name:/^1\. Event setup/})).toHaveAttribute('aria-current','step');
 await expect(guide.getByRole('button',{name:/^6\. Podium/})).toBeDisabled();
 await page.getByRole('button',{name:'Create the draw',exact:true}).click();
 await expect(guide.getByRole('button',{name:/^3\. Draw/})).toHaveAttribute('aria-current','step');
 await expect(guide.getByRole('button',{name:/^2\. Seed order .*skipped/})).toBeEnabled();
 const revision=()=>[...f.rows.values()][0].revision;
 const drawRev=revision();
 await guide.getByRole('button',{name:'Back a step',exact:true}).click();
 await expect(guide.getByText('Reviewing step 2 · current step 3')).toBeVisible();
 await guide.getByRole('button',{name:'Return to current step',exact:true}).click();
 await guide.getByRole('button',{name:'Open Live Scoring',exact:true}).click();
 expect(revision()).toBe(drawRev);
 await page.getByRole('button',{name:'Start this wave',exact:true}).click();
 await expect(guide.getByRole('button',{name:/^4\. Score waves/})).toHaveAttribute('aria-current','step');
 await expect(guide.getByRole('button',{name:/^5\. Knockouts/})).toBeDisabled();
 await page.getByLabel('Court 1 Team A score').fill('7');
 const underwayRev=revision();
 for(const step of [/^1\. Event setup/,/^2\. Seed order/,/^3\. Draw/])await guide.getByRole('button',{name:step}).click();
 await guide.getByRole('button',{name:'Return to current step',exact:true}).click();
 await expect(page.getByLabel('Court 1 Team A score')).toHaveValue('7');
 const box=await guide.boundingBox();
 expect(box.x+box.width).toBeLessThanOrEqual(390);
 expect(revision()).toBe(underwayRev);
 await page.reload();
 await expect(guide.getByRole('button',{name:/^4\. Score waves/})).toHaveAttribute('aria-current','step');
 expect(revision()).toBe(underwayRev);
});
