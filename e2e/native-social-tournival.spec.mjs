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
  if(i===5)await expect(page.getByRole('heading',{name:'Semi-finals',exact:true})).toBeVisible();
  if(i===6)await expect(page.getByRole('heading',{name:'Gold final and bronze playoff',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Start this wave',exact:true}).click();
  f.advance(10*60*1000);
  for(const c of [1,2]){
   await page.getByRole('spinbutton',{name:'Court '+c+' Team A score',exact:true}).fill('11');
   await page.getByRole('spinbutton',{name:'Court '+c+' Team B score',exact:true}).fill(i===0?'11':'7');
   if(i===0)await page.getByTestId('trial-court-'+c).getByLabel('Serving at the whistle').selectOption('B');
  }
  await expect(page.getByRole('button',{name:'Next: confirm wave'})).toBeDisabled();
  await page.getByRole('button',{name:'Save score for Court 1',exact:true}).click();
  await expect(page.getByText(/^Court 1 saved:/)).toBeVisible();
  await expect(page.getByRole('spinbutton',{name:'Court 2 Team A score',exact:true})).toHaveValue('11');
  await expect(page.getByRole('button',{name:'Next: confirm wave'})).toBeDisabled();
  await page.getByRole('button',{name:'Save score for Court 2',exact:true}).click();
  await expect(page.getByText(/^Court 2 saved:/)).toBeVisible();
  await page.getByRole('button',{name:'Next: confirm wave'}).click();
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
 await expect.poll(()=>page.evaluate(()=>window.testRoundAudio)).toEqual(['beep','beep','beep','Start round.','5','4','3','2','1','beep','beep','beep','Hand in your scores.']);
 expect(net).toEqual([]);
});

test('mobile Social timer pause, reload, resume and early end preserve draft scores and avoid duplicate cue',async({page,context,browser})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:390,height:900});
 const audio=()=>{window.testRoundAudio=[];Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices:()=>[],cancel(){},resume(){},speak(u){window.testRoundAudio.push(u.text);}}});};
 await page.addInitScript(audio);
 const at=new Date('2026-12-11T16:55:00Z'); await page.clock.install({time:at});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await page.getByRole('button',{name:'Create the draw',exact:true}).click();
 await page.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 await page.getByRole('button',{name:'Start this wave',exact:true}).click();
 await page.getByRole('button',{name:'Pause timer',exact:true}).click();
 const timer=page.getByRole('timer'); await expect(timer).toContainText('paused');
 const paused=await timer.innerText(); f.advance(30000);await page.clock.runFor(30000);
 expect(await timer.innerText()).toBe(paused);
 await page.getByLabel('Court 1 Team A score').fill('7');
 const follower=await browser.newContext(); await prepare(follower,'owner',f,net);
 const other=await follower.newPage(); await other.addInitScript(audio);
 await other.clock.install({time:new Date(+at+30000)}); await other.goto(page.url());
 await expect(other.getByRole('timer')).toContainText('paused');
 await page.getByRole('button',{name:'Resume timer',exact:true}).click();
 await expect(timer).not.toContainText('paused');
 const end=page.getByRole('button',{name:'End wave early → Scores',exact:true});
 page.once('dialog',d=>d.dismiss()); await end.click(); await expect(end).toBeVisible();
 page.once('dialog',d=>d.accept()); await end.click();
 await expect(page.getByText('Wave ended early. Enter and save the scores.',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Court 1 Team A score')).toHaveValue('7');
 await expect(page.getByRole('button',{name:'Save score for Court 1',exact:true})).toBeDisabled();
 await page.getByLabel('Court 1 Team B score').fill('5');
 await expect(page.getByRole('button',{name:'Save score for Court 1',exact:true})).toBeEnabled();
 await expect(page.getByRole('button',{name:'Start this wave',exact:true})).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>window.testRoundAudio.filter(x=>x==='Hand in your scores.'))).toHaveLength(1);
 await other.reload();await expect(other.getByText('Wave ended early. Enter and save the scores.',{exact:true})).toBeVisible();
 expect(await other.evaluate(()=>window.testRoundAudio)).toEqual([]);
 expect(net).toEqual([]);await follower.close();
});

test('two authorised accounts save different courts, preserve partial results, and resolve same-court conflicts',async({page,context,browser})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await page.getByRole('button',{name:'Create the draw',exact:true}).click();
 await page.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 await page.getByRole('button',{name:'Start this wave',exact:true}).click();
 const [record]=[...f.rows.values()];
 // Fixture-only access grant: same roles the real service accepts; no real records.
 f.rows.set(record.event_slug,{...record,host_user_id:allowed.id,host_expiration_ms:record.expiration_ms});
 f.advance(10*60*1000);
 const observer=await Promise.all([context.waitForEvent('page'),page.getByRole('link',{name:'Open player preview',exact:true}).click()]).then(a=>a[0]);
 const guestContext=await browser.newContext();
 await prepare(guestContext,'allowed',f,net);
 const guest=await guestContext.newPage();
 await guest.goto(page.url());
 await expect(guest.getByText('Host access is limited to this event.',{exact:true})).toBeVisible();
 const enter=async(p,c,a,b)=>{
   await p.getByRole('spinbutton',{name:'Court '+c+' Team A score',exact:true}).fill(a);
   await p.getByRole('spinbutton',{name:'Court '+c+' Team B score',exact:true}).fill(b);
 };
 const save=(p,c)=>p.getByRole('button',{name:'Save score for Court '+c,exact:true}).click();
 await enter(page,1,'11','7');await enter(guest,2,'10','6');
 await Promise.all([save(page,1),save(guest,2)]);
 await expect.poll(()=>Object.keys(JSON.parse(f.rows.get(record.event_slug).state_json).current.savedScores||{}).length).toBe(2);
 await page.reload();await guest.reload();
 await expect(page.getByText('Court 1 saved: 11–7',{exact:true})).toBeVisible();
 await expect(guest.getByText('Court 2 saved: 10–6',{exact:true})).toBeVisible();
 await expect(observer.getByRole('combobox',{name:'Choose your name'})).toBeVisible();
 await expect(observer.getByRole('button',{name:/save score|correct score/i})).toHaveCount(0);
 const view=await f.handle({user:owner,body:{event:record.event_slug,action:'player_preview'}});
 expect(view.body.board.waves[0].courts.map(c=>[c.result.scoreA,c.result.scoreB])).toEqual([[11,7],[10,6]]);
 expect(view.body.board.currentIndex).toBe(0);
 await page.getByRole('button',{name:'Correct score for Court 1'}).click();
 await guest.getByRole('button',{name:'Correct score for Court 1'}).click();
 await enter(page,1,'12','7');await enter(guest,1,'13','8');
 await page.getByRole('button',{name:'Save correction for Court 1'}).click();
 await expect(page.getByText('Court 1 saved: 12–7',{exact:true})).toBeVisible();
 await guest.getByRole('button',{name:'Save correction for Court 1'}).click();
 await expect(guest.getByText(/latest scores are shown/i)).toBeVisible();
 await guest.getByRole('button',{name:'Cancel correction'}).click();
 await expect(guest.getByText('Court 1 saved: 12–7',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Next: confirm wave'}).click();
 await expect(page.getByRole('heading',{name:'Qualification 2',exact:true})).toBeVisible();
 await guestContext.close();
});
