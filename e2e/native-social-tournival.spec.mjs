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
 await page.reload();
 await expect(page.getByRole('link',{name:'Open guest event as Super Admin',exact:true})).toHaveAttribute('href',guestHref);
 const guestContext=await browser.newContext();
 await prepare(guestContext,'allowed',f,net);
 const guest=await guestContext.newPage();
 await guest.goto(guestHref);
 await expect(guest.getByRole('textbox',{name:'Player names, one per line'})).toHaveValue('');
 await expect(guest.getByText('Host access is limited to this event.',{exact:true})).toBeVisible();
 await expect(guest.getByRole('button',{name:'Create event-only host link'})).toHaveCount(0);
 await guest.getByRole('textbox',{name:'Player names, one per line'}).fill(Array.from({length:10},(_,i)=>'Guest '+(i+1)).join('\n'));
 await guest.getByRole('button',{name:'Create the draw',exact:true}).click();
 await guest.getByRole('button',{name:'Generate player link',exact:true}).click();
 await expect(guest.getByRole('button',{name:'Copy player link',exact:true})).toBeVisible();
 await guest.reload();
 await expect(guest.getByText('The original link was not saved on this screen.',{exact:false})).toBeVisible();
 await expect(guest.getByRole('button',{name:'Generate player link',exact:true})).toHaveCount(0);
 const replace=guest.getByRole('button',{name:'Replace player link',exact:true});
 guest.once('dialog',d=>d.dismiss());await replace.click();
 await expect(guest.getByRole('button',{name:'Copy player link',exact:true})).toHaveCount(0);
 guest.once('dialog',d=>d.accept());await replace.click();
 await expect(guest.getByRole('button',{name:'Copy player link',exact:true})).toBeVisible();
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

test('Social draw highlights newly repeated partners and opponents across waves but still saves and continues',async({page,context})=>{
 const f=makeSocialTrialFixture();
 await prepare(context,'owner',f,[]);
 await page.setViewportSize({width:390,height:900});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await page.getByRole('button',{name:'Create the draw',exact:true}).click();
 const panel=page.getByRole('region',{name:'Qualification draw',exact:true});
 await expect(panel).toBeVisible();
 const initial=JSON.parse([...f.rows.values()][0].state_json);
 const {checkFairness,qualificationSlotIssues}=await page.evaluate(async()=>{
  const results=await Promise.all([import('/src/lib/tournivalEngine.js'),import('/src/lib/tournivalQualificationSlotIssues.js')]);
  window.sharedCheck=results[0].checkFairness;window.sharedSlotCheck=results[1].qualificationSlotIssues;
  return {checkFairness:typeof window.sharedCheck,qualificationSlotIssues:typeof window.sharedSlotCheck};
 });
 expect([checkFairness,qualificationSlotIssues]).toEqual(['function','function']);
 const proposal=await page.evaluate(waves=>{
  const rounds=waves.map((w,j)=>({...w,roundNumber:j+1}));
  const marks=items=>window.sharedSlotCheck(items,window.sharedCheck(items));
  const baseline=marks(rounds).get(1)??new Map();
  const labels=['Repeated partner','Repeated opponent'];
  for(let a=0;a<8;a++)for(let b=a+1;b<8;b++){
   const edited=structuredClone(rounds);
   const get=(i)=>[edited[0].courts[Math.floor(i/4)][i%4<2?'teamA':'teamB'],i%2];
   const [first,ia]=get(a),[second,ib]=get(b),p=first[ia];first[ia]=second[ib];second[ib]=p;
   const after=marks(edited).get(1)??new Map();
   const added=labels.map(label=>[...after].find(([id,issue])=>issue.labels.includes(label)&&!baseline.get(id)?.labels.includes(label))?.[0]);
   if(added.every(Boolean))return {a,b,added};
  }
  return null;
 },initial.waves.filter(w=>w.type==='qualification'));
 expect(proposal).not.toBeNull();
 const bySeat=n=>panel.getByTestId('social-draw-slot-'+Math.floor(n/4)+':'+n%4);
 const slot=id=>{const [court,side,seat]=id.split(':');return bySeat(Number(court)*4+(side==='B'?2:0)+Number(seat));};
 const swap=async()=>{await bySeat(proposal.a).click();await bySeat(proposal.b).click();};
 const labels=['Repeated partner','Repeated opponent'];
 const alerts=panel.locator('details[aria-label="Qualification draw advisories"]');
 const save=panel.getByRole('button',{name:'Save draw changes',exact:true});
 await swap();
 for(const [j,id] of proposal.added.entries()){
  await expect(slot(id)).toHaveAttribute('data-draw-issue','advisory');
  await expect(slot(id)).toContainText(labels[j]);
 }
 await alerts.locator('summary').click();
 await expect(alerts.getByText('Qualification 1',{exact:true})).toBeVisible();
 for(const id of proposal.added)await expect(alerts.locator('li').first()).toContainText('Court '+(Number(id.split(':')[0])+1));
 await panel.getByRole('button',{name:'Qualification 2',exact:true}).click();
 await expect(alerts.getByText('Qualification 1',{exact:true})).toBeVisible();
 await panel.getByRole('button',{name:/^Qualification 1 · Up next$/}).click();
 for(const [j,id] of proposal.added.entries())await expect(slot(id)).toContainText(labels[j]);
 await swap();
 for(const [j,id] of proposal.added.entries())await expect(slot(id)).not.toContainText(labels[j]);
 await swap();
 await expect(save).toBeEnabled();
 await save.click();
 await expect(save).toHaveCount(0);
 const updated=JSON.parse([...f.rows.values()][0].state_json);
 expect(updated.waves[0].courts).not.toEqual(initial.waves[0].courts);
 for(const [j,id] of proposal.added.entries())await expect(slot(id)).toContainText(labels[j]);
 await panel.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Qualification 1',exact:true})).toBeVisible();
});
