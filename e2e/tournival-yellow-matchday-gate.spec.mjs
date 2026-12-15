import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
});
test('existing Yellow delegated route uses single four-court Start Timer and only rehearsal write',async({page})=>{
 await page.addInitScript(()=>{
  window.yellowSpeech=[];
  const old=AudioContext.prototype.createOscillator;
  window.yellowSignals=[];
  AudioContext.prototype.createOscillator=function(){const tone=old.call(this);const start=tone.start.bind(tone);tone.start=at=>{window.yellowSignals.push(at);return start(at)};return tone;};
  window.speechSynthesis.speak=utterance=>window.yellowSpeech.push(utterance.text);
 });
 await page.clock.install();

 await page.goto('/e2e/tournivalPublicHarness.html?kind=rehearsal-host&timed-wave=qualification&yellow-matchday');
 const start=page.getByTestId('tournival-start-round');
 await expect(start).toHaveText('Start Timer · 4 courts');
 await expect(page.getByTestId('kotc-timer-start')).toHaveCount(0);
 await start.click();
 await expect(page.getByRole('status')).toContainText('Round started · 4 courts in play');
 const slim=page.getByTestId('yellow-slim-round-timer');
 await expect(slim).toBeVisible();
 const timer=page.getByTestId('kotc-timer-value');
 const atStart=await timer.textContent();
 await slim.getByRole('button',{name:'Expand timer'}).click();
 await expect(page.getByRole('button',{name:'Pause Timer'})).toBeVisible();
 await page.getByRole('button',{name:'Collapse timer'}).click();
 await expect(slim).toBeVisible();
 await expect.poll(()=>timer.textContent()).not.toBe(atStart);
 await expect.poll(()=>page.evaluate(()=>window.yellowSpeech)).toEqual(['Start round.']);
 expect(await page.evaluate(()=>window.yellowSignals.length)).toBe(3);
 await page.clock.fastForward(593000);
 await page.clock.runFor(8000);
 await expect(timer).toHaveText('00:00');
 expect(await page.evaluate(()=>window.yellowSpeech)).toEqual(['Start round.','5','4','3','2','1','Hand in your scores.']);


 const evidence=await page.evaluate(()=>({calls:window.hostPreviewCalls,saves:window.hostWaveSaves}));
 expect(evidence.saves).toHaveLength(1);
 expect(evidence.saves[0].matches.filter(m=>m.actualMatchStartedAt)).toHaveLength(4);
 expect(evidence.calls.some(x=>x.action==='rehearsal_host_save')).toBe(true);
 expect(evidence.calls.some(x=>x.action==='save'||x.action==='update_tournival')).toBe(false);
});
test('Red delegated route ignores Yellow-shaped query and retains old two controls',async({page})=>{
 await page.goto('/e2e/tournivalPublicHarness.html?kind=host&timed-wave=qualification&yellow-matchday');
 const timer=page.getByRole('region',{name:'Tournival round timer'});
 await expect(timer.getByTestId('tournival-start-round')).toHaveText('Start Round · 4 courts');
 await expect(timer.getByTestId('kotc-timer-start')).toBeVisible();
 expect(await page.evaluate(()=>window.hostWaveSaves)).toEqual([]);
});

test('three independent Yellow seats share qualification scores after a simulated lost connection',async({browser})=>{
 test.setTimeout(48000);
 const seats=[];let state,revision=14,dropB=true;
 const log=[];
 const rows=Array.from({length:16},(_,i)=>({id:'r'+i,playerId:'player'+(i+1),name:'Simulated Player '+(i+1),status:'confirmed',paymentStatus:'simulated',checkedIn:true}));
 const event={id:'test',name:'Shared Yellow Rehearsal'};
 const playerMap=Object.fromEntries(rows.map(r=>[r.playerId,r.name]));
 const record=()=>({revision,payload_json:JSON.stringify({rows,state})});
 const boot=async role=>{
  const ctx=await browser.newContext({viewport:{width:384,height:824}});
  seats.push(ctx);
  await ctx.addInitScript(()=>{
   Object.defineProperty(document,'hidden',{get:()=>false});
   window.followerSpeech=[];
   window.speechSynthesis.speak=utterance=>window.followerSpeech.push(utterance.text);
  });
  await ctx.exposeBinding('yellowBridge',async(_source,body,initial)=>{
   if(!state)state={...initial,rehearsal:true};
   log.push({role,action:body.action,revision:state.revision});
   if(body.action==='tournival_registrations')return {registrations:rows,capacity:16};
   if(body.action==='rehearsal_load')return {record:record()};
   if(body.action==='rehearsal_preview')return {preview:{tournament:event,state,playerMap}};
   if(body.action==='rehearsal_save'){
    if(revision!==body.expectedRevision)return {error:'Stale rehearsal',status:409};
    state=body.payload.state; revision++;
    // Send the receipt late, so a timer incorrectly anchored to local
    // confirmation is more than one second behind the follower clocks.
    if(revision===15)await new Promise(resolve=>setTimeout(resolve,2350));
    return {success:true,record:record()};
   }
   if(body.action==='rehearsal_host_save'){
    await new Promise(resolve=>setTimeout(resolve,role==='host-b'?450:220));
    if(role==='host-b'&&dropB){dropB=false;log.push({role,outcome:'drop'});return {error:'Connection interrupted',status:503};}
    if(state.revision!==body.expectedRevision){log.push({role,outcome:'conflict'});return {error:'Rehearsal revision changed',status:409};}
    state={...JSON.parse(body.stateJson),revision:state.revision+1,rehearsal:true,lastOperationId:body.operationId};revision++;
    return {success:true,revision:state.revision};
   }
   throw Error('Unsupported shared fixture operation '+body.action);
  });
  await ctx.route('**/*',async r=>{
   const url=new URL(r.request().url());if(url.hostname!=='127.0.0.1')return r.abort();
   const admin=url.pathname.endsWith('/tournivalHostHarness.jsx');
   if(!admin&&!url.pathname.endsWith('/tournivalPublicHarness.jsx'))return r.continue();
   const res=await r.fetch(),source=await res.text();
   const needle=admin?'async (name, payload) => {':'async (name, body) => {';
   if(!source.includes(needle))throw Error('Missing fixture injection point');
   const b=admin?'payload':'body';
   const cond=admin?"name==='legacyTournamentManager'&&['tournival_registrations','rehearsal_load','rehearsal_save'].includes(payload.action)":"name==='legacyTournamentManager'&&body.tournamentId==='test'";
   const next=source.replace(needle,needle+`if(${cond}){const data=await window.yellowBridge(${b},${admin?'currentState':'hostState'});if(data.status)throw Object.assign(Error(data.error),{response:{status:data.status}});return {data};}`);
   await r.fulfill({response:res,body:next});
  });
  const page=await ctx.newPage();
  await page.goto('/e2e/'+(role==='organiser'?'tournivalHostHarness.html?timed-organiser=1':'tournivalPublicHarness.html?kind=rehearsal-host&timed-wave=qualification&yellow-matchday'));
  return page;
 };
 try{
  const owner=await boot('organiser');
  await owner.getByRole('button',{name:'Testing & Admin',exact:false}).click();
  await owner.getByRole('button',{name:'Rehearse This Tournament'}).click();
  await expect(owner.getByText('REHEARSAL — NOT LIVE',{exact:true})).toBeVisible();
  const start=owner.getByTestId('tournival-start-round');
  await expect(start).toHaveText('Start Timer · 4 courts',{timeout:8000});
  await start.click();
  await expect.poll(()=>state?.matches.filter(m=>m.actualMatchStartedAt).length).toBe(4);
  const [a,b]=await Promise.all([boot('host-a'),boot('host-b')]);
  const readClock=async page=>{
   const text=await page.getByTestId('tournival-follower-timer').textContent({timeout:8000});
   return text.split(':').reduce((n,v)=>60*n+Number(v),0);
  };
  const initial=await Promise.all([readClock(a),readClock(b)]);
  const readOwner=async()=>{const text=await owner.getByTestId('kotc-timer-value').textContent();return text.split(':').reduce((n,v)=>60*n+Number(v),0);};
  await expect.poll(()=>owner.evaluate(()=>window.followerSpeech)).toEqual(['Start round.']);
  await expect.poll(async()=>{const times=await Promise.all([readOwner(),readClock(a),readClock(b)]);return Math.max(...times)-Math.min(...times);}).toBeLessThanOrEqual(1);

  await expect.poll(()=>readClock(a)).toBeLessThan(initial[0]);
  await expect.poll(()=>readClock(b)).toBeLessThan(initial[1]);
  expect(await a.evaluate(()=>window.followerSpeech)).toEqual([]);
  expect(await b.evaluate(()=>window.followerSpeech)).toEqual([]);
  const before=await readClock(b);
  await b.reload();
  await expect.poll(()=>readClock(b)).toBeLessThanOrEqual(before);
  expect(await b.evaluate(()=>window.followerSpeech)).toEqual([]);

  const card=(page,n)=>page.locator('article').filter({has:page.getByRole('heading',{name:'Court '+n,exact:true})});
  const save=c=>c.getByRole('button',{name:'Save Score & End Match',exact:true});
  for(const [c,x,y] of [[card(a,1),'9','6'],[card(b,2),'10','7']]){
   await c.getByLabel(/A score/).fill(x,{timeout:5000});
   await c.getByLabel(/B score/).fill(y,{timeout:5000});
  }
  await Promise.all([save(card(a,1)).click(),save(card(b,2)).click()]);
  await expect.poll(()=>state.matches.filter(m=>m.result).map(m=>[m.result.scoreA,m.result.scoreB]).sort()).toEqual([[10,7],[9,6]]);
  expect(log.some(x=>x.role==='host-b'&&x.outcome==='drop')).toBe(true);
  await expect.poll(()=>log.some(x=>x.role==='organiser'&&x.action==='rehearsal_load'&&x.revision===state.revision),{timeout:17000}).toBe(true);
  for(const [page,n,x,y] of [[a,3,'8','5'],[b,4,'11','6']]){
   const c=card(page,n);
   await c.getByLabel(/A score/).fill(x);
   await c.getByLabel(/B score/).fill(y);
   await save(c).click();
  }
  await expect.poll(()=>state.matches.filter(m=>m.round===2&&m.status==='playing').length).toBe(4);
  expect(state.matches.filter(m=>m.round===2&&m.actualMatchStartedAt!=null)).toHaveLength(0);
  await Promise.all([a,b].map(page=>expect(page.getByTestId('tournival-start-round')).toHaveText('Start Timer · 4 courts',{timeout:14000})));
  await expect(owner.getByTestId('tournival-start-round')).toHaveText('Start Timer · 4 courts',{timeout:17000});
  expect(log.some(x=>['update_tournival','save'].includes(x.action))).toBe(false);
 }finally{
  console.log('Yellow fixture calls:',JSON.stringify(log));
  await Promise.allSettled(seats.map(ctx=>ctx.close()));
 }
});

for(const extras of [1,2])test(`Yellow mobile names ${extras} sit-out players without creating unplanned courts`,async({page})=>{
 await page.setViewportSize({width:384,height:824});
 await page.goto('/e2e/tournivalPublicHarness.html?kind=rehearsal-host&timed-wave=qualification&yellow-matchday&extra-bench='+extras);
 await expect(page.getByTestId('tournival-start-round')).toHaveText('Start Timer · 4 courts');
 await expect(page.getByText('Sitting out this round:',{exact:true})).toBeVisible();
 const bench=page.getByTestId('yellow-timed-sit-outs');
 await expect(bench).toHaveText(extras===2?'Sitting out this round: Bench Player 1, Bench Player 2':'Sitting out this round: Bench Player 1');
});

test('Yellow prefers identified female English across locales; normal KOTC default remains locale-first',async({page})=>{
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'languages',{get:()=>['en-US']});
  Object.defineProperty(navigator,'language',{get:()=>'en-US'});
 });
 await page.goto('/e2e/tournivalPublicHarness.html?kind=rehearsal-host&timed-wave=qualification&yellow-matchday');
 const selected=await page.evaluate(async()=>{
  const {chooseRallyHubVoice}=await import('/src/lib/rallyHubHallAudio.js');
  const localeMale={name:'Male same locale',lang:'en-US',default:true}, otherFemale={name:'Female UK',lang:'en-GB'};
  const otherLanguage={name:'Female French',lang:'fr-FR'}, david={name:'Microsoft David Desktop',lang:'en-US',default:true}, zira={name:'Microsoft Zira Desktop',lang:'en-GB'};
  return [
   chooseRallyHubVoice([localeMale,otherFemale,otherLanguage],'yellow_female_english')?.name,
   chooseRallyHubVoice([localeMale,otherFemale,otherLanguage],'rallyhub_default')?.name,
   chooseRallyHubVoice([localeMale,otherLanguage],'yellow_female_english')?.name,
   chooseRallyHubVoice([otherLanguage],'yellow_female_english'),
   chooseRallyHubVoice([david,zira],'yellow_female_english')?.name,
   chooseRallyHubVoice([david,zira],'rallyhub_default')?.name,
  ];
 });
 expect(selected).toEqual(['Female UK','Male same locale','Male same locale',null,'Microsoft Zira Desktop','Microsoft David Desktop']);
});

test('completed Yellow can test the actual start cue with zero writes',async({page})=>{
 await page.addInitScript(()=>{
  window.previewVoice=[];
  window.SpeechSynthesisUtterance=class {constructor(text){this.text=text}};
  const old=AudioContext.prototype.createOscillator;
  window.previewBeeps=0;
  AudioContext.prototype.createOscillator=function(){window.previewBeeps++;return old.call(this)};
  window.speechSynthesis.getVoices=()=>[{name:'Microsoft David Desktop',lang:'en-US',default:true},{name:'Microsoft Zira Desktop',lang:'en-GB'}];
  window.speechSynthesis.speak=u=>window.previewVoice.push([u.text,u.voice.name]);
 });
 await page.goto('/e2e/tournivalPublicHarness.html?kind=rehearsal-host&timed-wave=qualification&yellow-matchday&host-prize&medal-prize');
 const control=page.getByRole('button',{name:'Test speaker and spoken announcement'});
 await expect(control).toBeVisible();
 await control.click();
 await expect.poll(()=>page.evaluate(()=>window.previewVoice)).toEqual([['Start round.','Microsoft Zira Desktop']]);
 expect(await page.evaluate(()=>[window.previewBeeps,window.hostWaveSaves.length])).toEqual([3,0]);
 await page.goto('/e2e/tournivalPublicHarness.html?kind=host&timed-wave=qualification&host-prize&medal-prize');
 await expect(control).toHaveCount(0);
});

test('completed Yellow waits briefly for a named female voice, remembers her, and reports a named fallback',async({page})=>{
 await page.addInitScript(()=>{
  window.previewVoice=[];
  window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
  window.speechSynthesis.getVoices=()=>window.availableVoices||[];
  window.speechSynthesis.speak=u=>{
   window.previewVoice.push([u.text,u.voice?.name||null]);
   u.onstart?.();
  };
 });
 const route='/e2e/tournivalPublicHarness.html?kind=rehearsal-host&timed-wave=qualification&yellow-matchday&host-prize&medal-prize';
 await page.goto(route);
 const control=page.getByRole('button',{name:'Test speaker and spoken announcement'});
 const male={name:'Microsoft David Desktop',lang:'en-US',voiceURI:'voice-david',default:true};
 const female={name:'Microsoft Zira Desktop',lang:'en-GB',voiceURI:'voice-zira'};
 await control.click();
 await page.evaluate(({female,male})=>{
   setTimeout(()=>{window.availableVoices=[male];speechSynthesis.dispatchEvent(new Event('voiceschanged'));},350);
   setTimeout(()=>{window.availableVoices=[male,female];speechSynthesis.dispatchEvent(new Event('voiceschanged'));},850);
 },{female,male});
 await expect.poll(()=>page.evaluate(()=>window.previewVoice)).toEqual([['Start round.',female.name]]);
 await expect(page.getByText('Female English voice selected: '+female.name+'.',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>localStorage.getItem('rallyhub-confirmed-native-hall-voice'))).toBe(female.voiceURI);
 await page.reload();
 await page.evaluate(({female,male})=>{window.availableVoices=[male,{name:'Microsoft Jenny',lang:'en-US',voiceURI:'voice-jenny'},female];},{female,male});
 await control.click();
 await expect.poll(()=>page.evaluate(()=>window.previewVoice)).toEqual([['Start round.',female.name]]);
 await page.evaluate(m=>{window.availableVoices=[m];},male);
 await control.click();
 await expect.poll(()=>page.evaluate(()=>window.previewVoice)).toEqual([['Start round.',female.name],['Start round.',male.name]]);
 await expect(page.getByText('No female English voice detected. Using '+male.name+'.',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>[localStorage.getItem('rallyhub-confirmed-native-hall-voice'),window.hostWaveSaves.length])).toEqual([female.voiceURI,0]);
});
