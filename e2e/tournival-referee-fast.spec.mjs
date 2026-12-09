import {test,expect} from '@playwright/test';
import {knockoutOperation} from '../base44/functions/tournivalHostAccess/knockoutOperation.ts';
import {playerSport} from '../base44/functions/tournivalPlayerPortal/playerSport.ts';

const names=Object.fromEntries(Array.from({length:8},(_,i)=>['p'+i,'Test Player '+(i+1)]));
const pair=(n,seed)=>({seed,player1:{id:'p'+n,name:names['p'+n]},player2:{id:'p'+(n+1),name:names['p'+(n+1)]}});
const pairs=[pair(0,1),pair(2,2),pair(4,3),pair(6,4)];
const event={id:'referee-test',name:'Isolated medal test',status:'In Progress'};

for(const kind of ['live','yellow'])test('two fast taps, independent hosts, player and return to podium: '+kind,async({context})=>{
 test.setTimeout(50000);
 await context.addInitScript(()=>Object.defineProperty(document,'hidden',{get:()=>false}));
 const lostResponse=kind==='live';
 const gold={id:'f',stage:'Final',label:'Gold',court:1,actualMatchStartedAt:Date.now(),pair1:pairs[0],pair2:pairs[1],result:null,
  refereeScore:{actor:'phone',revision:2,history:[...Array(8).fill('A'),...Array(7).fill('B')],scoreA:8,scoreB:7}};
 const bronze={id:'b',stage:'3rd',label:'Bronze',court:2,actualMatchStartedAt:Date.now()-40000,finishedAt:Date.now(),pair1:pairs[2],pair2:pairs[3],result:{scoreA:11,scoreB:8,winner:'A'}};
 let state={revision:12,actualStartedAt:Date.now(),status:'Group Complete',numCourts:4,matchFormat:'first_11_by1',matches:[],rounds:[],knockoutState:{currentStage:'Final',pairs,bracket:[gold,bronze]}};
 let reads=0,attempts=[],first=true,release;
 const gate=new Promise(resolve=>{release=resolve});
 await context.route(/^https?:\/\//,async route=>{
  const u=new URL(route.request().url());
  if(u.hostname!=='127.0.0.1')return route.abort();
  if(u.pathname!=='/__referee_fast_mock')return route.continue();
  const {name,body,viewer}=route.request().postDataJSON();
  const snapshot=()=>({event,tournament:event,state,playerMap:names});
  const result=(data,status=200)=>route.fulfill({status,json:data});
  if(name==='tournivalPlayerPortal'){const stage=state.knockoutState.bracket.every(m=>m.result)?'results':'knockout';return result({success:true,event,stage,player:{id:'p0',name:names.p0},displayNames:names,...playerSport(state,stage,'p0')});}
  if(body.action==='get'||body.action==='rehearsal_preview'){
   if(viewer==='phone')reads++;
   return result(kind==='yellow'?{preview:snapshot()}:{success:true,...snapshot()});
  }
  if(body.action==='rehearsal_referee'||body.action==='knockout'){
   attempts.push({id:body.operationId,kind:body.kind});
   if(state.refereeOperations?.includes(body.operationId))return result({success:true,state,revision:state.revision,duplicate:true});
   if(body.expectedRevision!==state.revision)return result({error:'Stale state'},409);
   const hold=first&&body.kind==='point';
   if(hold){first=false;await gate;}
   try{
    state={...knockoutOperation(state,body,viewer),revision:state.revision+1,lastOperationId:body.operationId,refereeOperations:[...(state.refereeOperations||[]),body.operationId]};
    if(hold&&lostResponse)return result({error:'Response lost after commit'},503);
    return result({success:true,state,revision:state.revision});
   }catch(e){return result({error:e.message},409);}
  }
  return result({error:'Unexpected fixture operation '+name},400);
 });
 const open=async(k,id)=>{
  const page=await context.newPage();await page.setViewportSize({width:390,height:844});await page.goto('/e2e/tournivalRefereeFastHarness.html?kind='+k+'&id='+id+(k==='live'&&id==='phone'?'&referee=f&keep=original':''));return page;
 };
 const [phone,host1,host2,player]=await Promise.all([open(kind,'phone'),open(kind,'host-1'),open(kind,'host-2'),open('player','viewer')]);
 if(kind==='yellow'){
 await phone.getByRole('button',{name:'Referee scoring',exact:true}).first().click();
 await phone.getByRole('button',{name:'Open referee scoring',exact:true}).click();
 }
 const plus=phone.getByRole('button',{name:'Add point to pair A'});
 const local=phone.getByTestId('referee-score-A');
 const back=phone.getByRole('button',{name:'Return to Host Control Centre'});
 await expect(local).toHaveText('8');
 const startingReads=reads;
 try{
  await plus.click();await plus.click();
  await expect(local).toHaveText('10',{timeout:1400});
  await expect(phone.getByText('Saving 2 changes… Confirmed 8–7',{exact:true})).toBeVisible();
  await expect(back).toBeDisabled();
  expect(attempts).toHaveLength(1);
 }finally{release();}
 await expect(phone.getByText('Score synchronised',{exact:true})).toBeVisible({timeout:8000});
 expect(state.knockoutState.bracket[0].refereeScore.scoreA).toBe(10);
 expect(new Set(attempts.map(t=>t.id)).size).toBe(2);
 expect(attempts).toHaveLength(lostResponse?3:2);
 expect(reads).toBe(startingReads);
 for(const host of [host1,host2])await expect(host.getByLabel('Confirmed referee score for pair 1')).toHaveText('10',{timeout:12000});
 await expect(player.getByText('10',{exact:true}).first()).toBeVisible({timeout:22000});
 await plus.click();
 const submit=phone.getByRole('button',{name:'Confirm & Submit Result'});
 await expect(submit).toBeEnabled();
 phone.once('dialog',dialog=>dialog.accept());
 await submit.click();
 await expect(phone.getByText('Result confirmed',{exact:true})).toBeVisible();
 await back.click();
 await expect(phone.getByLabel('Final medal winners',{exact:true})).toBeVisible({timeout:8000});
 expect(state.knockoutState.bracket[0].result).toEqual({scoreA:11,scoreB:7,winner:'A'});
 expect(reads).toBeGreaterThan(startingReads);
 if(kind==='live'){
  const url=new URL(phone.url());
  expect(url.searchParams.has('referee')).toBe(false);
  expect(url.searchParams.get('keep')).toBe('original');
  await phone.reload();
  await expect(phone.getByLabel('Final medal winners',{exact:true})).toBeVisible();
 }
});

