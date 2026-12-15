import {test,expect} from '@playwright/test';
import {planYellowEndRoundEarly} from '../base44/shared/tournivalYellowEndRoundEarly.mjs';
import {currentYellowWaveClock} from '../base44/shared/tournivalYellowWaveClock.mjs';
test('yellow organiser ends all courts once, followers stay silent and scores remain available',async({browser})=>{
 test.setTimeout(45000);
 const seats=[];let state,revision=14,ends=0,receipt;
 const rows=Array.from({length:16},(_,i)=>({id:'r'+i,playerId:'player'+(i+1),name:'Simulated Player '+(i+1),status:'confirmed',paymentStatus:'simulated',checkedIn:true}));
 const event={id:'test',name:'Shared Yellow Rehearsal'},playerMap=Object.fromEntries(rows.map(r=>[r.playerId,r.name]));
 const record=()=>({revision,payload_json:JSON.stringify({rows,state})});
 const boot=async role=>{
  const ctx=await browser.newContext({viewport:{width:384,height:824}});seats.push(ctx);
  await ctx.addInitScript(()=>{Object.defineProperty(document,'hidden',{get:()=>false});window.earlySpeech=[];window.speechSynthesis.speak=u=>window.earlySpeech.push(u.text);});
  await ctx.exposeBinding('earlyBridge',async(_source,body,initial)=>{
   if(!state)state={...initial,rehearsal:true};
   if(body.action==='tournival_registrations')return {registrations:rows,capacity:16};
   if(body.action==='rehearsal_load')return {record:record()};
   if(body.action==='rehearsal_preview')return {preview:{tournament:event,state,playerMap}};
   if(body.action==='rehearsal_save'){if(revision!==body.expectedRevision)return {error:'Stale',status:409};state=body.payload.state;revision++;return {success:true,record:record()};}
   if(body.action==='rehearsal_wave_end'){
    if(role!=='organiser')return {error:'Owner only',status:403};
    const plan=planYellowEndRoundEarly({scope:{mode:'yellow_rehearsal',rehearsalId:'test',ownerUserId:'owner'},actor:{role:'wave_owner',userId:'owner'},
     state:{...state,rehearsalId:'test',currentWave:currentYellowWaveClock(state)},command:body,nowMs:Date.now()});
    if(plan.kind==='reject')return {error:plan.code,status:409};
    if(plan.kind==='apply'){ends++;receipt=plan.receipt;state={...state,revision:plan.nextState.revision,waveEnds:plan.nextState.waveEnds};revision++;}
    return {success:true,applied:plan.kind==='apply',receipt:plan.receipt,record:record()};
   }
   throw Error('Unsupported fixture action '+body.action);
  });
  await ctx.route('**/*',async r=>{
   const url=new URL(r.request().url());if(url.hostname!=='127.0.0.1')return r.abort();
   const admin=url.pathname.endsWith('/tournivalHostHarness.jsx');
   if(!admin&&!url.pathname.endsWith('/tournivalPublicHarness.jsx'))return r.continue();
   const res=await r.fetch(),source=await res.text();
   const needle=admin?'async (name, payload) => {':'async (name, body) => {';
   const cond=admin?"name==='legacyTournamentManager'&&['tournival_registrations','rehearsal_load','rehearsal_save','rehearsal_wave_end'].includes(payload.action)":"name==='legacyTournamentManager'&&body.tournamentId==='test'";
   if(!source.includes(needle))throw Error('Missing fixture injection point');
   await r.fulfill({response:res,body:source.replace(needle,needle+'if('+cond+'){const data=await window.earlyBridge('+(admin?'payload,currentState':'body,hostState')+');if(data.status)throw Object.assign(Error(data.error),{response:{status:data.status}});return {data};}')});
  });
  const page=await ctx.newPage();
  await page.goto('/e2e/'+(role==='organiser'?'tournivalHostHarness.html?timed-organiser=1':'tournivalPublicHarness.html?kind=rehearsal-host&timed-wave=qualification&yellow-matchday'));
  return page;
 };
 try{
  const owner=await boot('organiser');
  await owner.getByRole('button',{name:'Testing & Admin',exact:false}).click();
  await owner.getByRole('button',{name:'Rehearse This Tournament'}).click();
  const start=owner.getByTestId('tournival-start-round');
  await expect(start).toHaveText('Start Timer · 4 courts',{timeout:8000});await start.click();
  const action=owner.getByTestId('yellow-end-wave');await expect(action).toBeVisible();
  const f=await boot('host-a');await expect(f.getByTestId('tournival-follower-timer')).toBeVisible();
  await expect(f.getByTestId('yellow-end-wave')).toHaveCount(0);
  const old=JSON.stringify([state.matches,state.results,state.currentRound,state.knockoutState]);
  owner.once('dialog',d=>d.dismiss());await action.click();expect(ends).toBe(0);
  owner.once('dialog',d=>d.accept());await action.click();
  await expect(owner.getByText('Round ended early · enter court scores',{exact:true})).toBeVisible();
  await expect.poll(()=>owner.evaluate(()=>window.earlySpeech.filter(s=>s==='Round ended. Please hand in your scores.'))).toHaveLength(1);
  expect(ends).toBe(1);expect(receipt.endedAtMs).toBeGreaterThan(0);
  expect(JSON.stringify([state.matches,state.results,state.currentRound,state.knockoutState])).toBe(old);
  await expect(f.getByTestId('tournival-follower-timer')).toHaveText('00:00',{timeout:10000});
  await f.reload();await expect(f.getByTestId('tournival-follower-timer')).toHaveText('00:00');
  expect(await f.evaluate(()=>window.earlySpeech)).toEqual([]);
  await expect(f.getByRole('button',{name:'Save Score & End Match',exact:true})).toHaveCount(4);
 }finally{await Promise.all(seats.map(s=>s.close()));}
});