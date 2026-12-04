import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {knockoutOperation} from '../base44/functions/tournivalHostAccess/knockoutOperation.ts';
import {playerSport} from '../base44/functions/tournivalPlayerPortal/playerSport.ts';
const names=Object.fromEntries(Array.from({length:8},(_,i)=>['p'+i,'Fictional Player '+(i+1)]));
const pair=i=>({player1:{id:'p'+i,name:names['p'+i]},player2:{id:'p'+(i+1),name:names['p'+(i+1)]}});
let state={revision:1,status:'Group Complete',numCourts:4,matchFormat:'first_11_by1',matches:[],rounds:[],knockoutState:{currentStage:'Final',bracket:[{id:'f',stage:'Final',court:1,actualMatchStartedAt:Date.now(),pair1:pair(0),pair2:pair(2)},{id:'b',stage:'3rd',court:2,actualMatchStartedAt:Date.now(),pair1:pair(4),pair2:pair(6)}]}};
const event={id:'simulation',name:'Medal simulation',status:'In Progress'};
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
const ctx=await browser.newContext();
await ctx.route('**/__medal_sim',async route=>{const {name,body}=route.request().postDataJSON();let data,status=200;try{
if(name==='tournivalHostAccess'){if(body.action==='knockout'){if(body.expectedRevision!==state.revision)throw Object.assign(Error('Stale'),{status:409});state={...knockoutOperation(state,body,body.token),revision:state.revision+1,lastOperationId:body.operationId};}data={success:true,event,state,playerMap:names,hostName:body.token};}
else if(name==='tournivalPublicRead'){data={success:true,event,state,playerMap:names,revision:state.revision};}
else if(name==='tournivalPlayerPortal'){data={success:true,event,stage:'knockout',player:{id:'p0',name:names.p0,registrationStatus:'confirmed',paymentStatus:'paid'},displayNames:names,...playerSport(state,'knockout','p0'),revision:state.revision};}
else throw Error('Unexpected '+name);
}catch(e){status=e.status||400;data={error:e.message};}await route.fulfill({status,json:data});});
const open=async(kind,width,height)=>{const p=await ctx.newPage();await p.setViewportSize({width,height});await p.goto('http://127.0.0.1:5173/e2e/tournivalMedalSyncHarness.html?kind='+kind);return p;};
const [a,b,h,p]=await Promise.all([open('host/A',390,844),open('host/B',390,844),open('hall',1920,1080),open('player/P',640,850)]);
for(const host of [a,b])await host.getByRole('button',{name:'Knockout',exact:true}).click();
const panel=(page,title)=>page.locator('section').filter({has:page.getByRole('heading',{name:title+' · Referee scoring',exact:true})});
const f=panel(a,'Final'),bronze=panel(b,'Bronze playoff');
await f.getByRole('button',{name:'Claim referee duty'}).click();await bronze.getByRole('button',{name:'Claim referee duty'}).click();
await f.getByRole('button',{name:'Pair A +1'}).click();await bronze.getByRole('button',{name:'Pair B +1'}).click();
await h.locator('[data-medal-match="Final"] strong').first().filter({hasText:'1'}).waitFor({timeout:15000});
await h.locator('[data-medal-match="3rd"] strong').last().filter({hasText:'1'}).waitFor({timeout:15000});
assert.equal(await h.locator('[data-medal-match]').count(),2);
assert.ok(await h.getByText('Fictional Player 1',{exact:true}).isVisible());
await p.getByText('Fictional Player 1',{exact:true}).first().waitFor({timeout:15000});
await f.getByRole('button',{name:'Undo point'}).click();
await h.locator('[data-medal-match="Final"] strong').first().filter({hasText:'0'}).waitFor({timeout:15000});
console.log('PASS two mobile hosts, shared simulated backend, hall score updates, undo, player page rendered');
}finally{await browser.close();}
