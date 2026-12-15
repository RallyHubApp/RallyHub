import {test,expect} from '@playwright/test';
import {makeSocialTrialFixture,owner,allowed,stranger} from '../tests/fixtures/nativeSocialTrials.mjs';
const origin='http://127.0.0.1:5189';
const prepare=async (context,role,fixture,net)=>{
 await context.addInitScript(role=>window.localStorage.setItem('test-trial-account',role),role);
 await context.route(/^https?:\/\//,async route=>{
  const url=new URL(route.request().url());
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
 const forecast=async()=>{
  await expect(page.getByText('92 minutes total · finish around 15:32',{exact:true})).toBeVisible();
  await expect(page.getByText('50 min qualifying (5 waves) · 10 min semi-final (1 wave) · 10 min gold final + bronze (1 wave)',{exact:true})).toBeVisible();
  await expect(page.getByText('10 min setup + 12 min score entry and changeovers (2 min × 6 gaps).',{exact:true})).toBeVisible();
  await expect(page.getByText('10 min per timed qualifying wave · 10 min per timed early knockout wave · 10 min per timed final/medal wave · estimate only',{exact:true})).toBeVisible();
  await expect(page.getByText('4 qualifying games per player · 5 qualifying waves + 2 knockout waves',{exact:true})).toBeVisible();
  await expect(page.getByText('Estimated to fit the booking, with 28 min spare.',{exact:true})).toBeVisible();
 };
 await forecast();
 await page.getByRole('button',{name:'Create the draw',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Qualification draw',exact:true})).toBeVisible();
 const savedDraw=JSON.stringify([...f.rows.values()]);
 await page.getByRole('button',{name:'Event Setup',exact:true}).click();
 await forecast();
 expect(JSON.stringify([...f.rows.values()])).toBe(savedDraw);
 const before=JSON.parse([...f.rows.values()][0].state_json);
 await page.getByText('Planning assumptions',{exact:true}).click();
 await page.getByLabel('Timed semi-final / quarter-final wave (minutes)').fill('8');
 await page.getByLabel('Timed final / medal wave (minutes)').fill('12');
 await page.getByRole('button',{name:'Save timing only',exact:true}).click();
 await expect(page.getByText('Timing saved. The draw is unchanged.',{exact:true})).toBeVisible();
 const after=JSON.parse([...f.rows.values()][0].state_json);
 expect({...after,settings:before.settings}).toEqual(before);
 expect(after.settings).toMatchObject({minutes:10,semiMinutes:8,finalMinutes:12});
 await page.getByRole('button',{name:'Draw',exact:true}).click();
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
  if(i===5)await expect(page.getByRole('heading',{name:'Semi-finals',exact:true})).toBeVisible();
  if(i===6)await expect(page.getByRole('heading',{name:'Gold final and bronze playoff',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Start this wave',exact:true}).click();
  if(i===5||i===6)await expect(page.getByRole('timer')).toContainText((i===5?'8':'12')+' minutes on the courts');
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

test('fair wave choice and per-wave waiting are visible before Create on mobile',async({page,context})=>{
 const f=makeSocialTrialFixture(), net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:390,height:900});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await page.getByLabel('Plan qualification by').selectOption('waves');
 const waves=page.getByRole('combobox',{name:'Qualification waves',exact:true});
 await expect(waves.locator('option[value="4"]')).toHaveCount(0);
 await waves.selectOption('3');
 await expect(page.getByText('Courts used per wave: 2, 2, 1')).toBeVisible();
 await expect(page.getByText('Players sitting out per wave: 2, 2, 6')).toBeVisible();
 await expect(page.getByText('10 players · 2 games each · 2 courts booked',{exact:true})).toBeVisible();
 await page.getByLabel('Booked courts').fill('3');
 await expect(page.getByText('Up to 2 of 3 booked courts can be used: doubles needs four players per court.')).toBeVisible();
 await page.getByLabel('Booked courts').fill('2');
 const knockout=page.getByRole('combobox',{name:'Knockout',exact:true});
 await knockout.selectOption('2');
 await expect(page.getByText('30 min qualifying (3 waves) · 10 min final (1 wave)',{exact:true})).toBeVisible();
 await page.getByLabel('Player names, one per line').fill(Array.from({length:16},(_,i)=>'Sample '+(i+1)).join('\n'));
 await waves.selectOption('4');
 await knockout.selectOption('8');
 await expect(page.getByText('40 min qualifying (4 waves) · 20 min quarter-final (2 waves) · 10 min semi-final (1 wave) · 10 min gold final + bronze (1 wave)',{exact:true})).toBeVisible();
 await knockout.selectOption('4');
 await page.getByLabel('Player names, one per line').fill(Array.from({length:12},(_,i)=>'Sample '+(i+1)).join('\n'));
 await page.getByLabel('Booked courts').fill('3');
 await waves.selectOption('4');
 await expect(page.getByText('12 players · 4 games each · 3 courts booked',{exact:true})).toBeVisible();
 await expect(page.getByText('Courts used per wave: 3, 3, 3, 3')).toBeVisible();
 await expect(page.getByRole('combobox',{name:'Knockout',exact:true}).locator('option[value="8"]')).toHaveAttribute('disabled','');
 await page.getByRole('combobox',{name:'Scoring',exact:true}).selectOption('first_15_by2');
 await expect(page.getByText('15 min per qualifying wave · 15 min per early knockout wave · 22 min per medal wave · estimate only',{exact:true})).toBeVisible();
 await page.getByText('Planning assumptions',{exact:true}).click();
 await page.getByLabel('Semi-final / quarter-final estimate (minutes)').fill('12');
 await expect(page.getByText('15 min per qualifying wave · 12 min per early knockout wave · 22 min per medal wave · estimate only',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Create the draw',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Qualification draw',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Qualification 4',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Qualification 5',exact:true})).toHaveCount(0);
 expect(net).toEqual([]);
});
