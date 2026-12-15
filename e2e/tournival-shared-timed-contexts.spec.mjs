import {test, expect} from '@playwright/test';

test('five isolated browser seats share timed start and concurrent score attempts', async ({browser}) => {
 test.setTimeout(40000);
 const seats={}; let state; const audit=[]; let dropB=true;
 const ids=Array.from({length:16},(_,i)=>'player'+(i+1));
 const names=Object.fromEntries(ids.map((id,i)=>[id,'Simulated Player '+(i+1)]));
 const event={id:'tournival-test',name:'Shared Synthetic Tournival',status:'In Progress'};
 const boot=async(role)=>{
   const context=await browser.newContext({viewport:{width:384,height:824},colorScheme:'dark'});
   seats[role]=context;
   await context.addInitScript(()=>Object.defineProperty(document,'hidden',{get:()=>false}));
   await context.exposeBinding('matchdayShared',async(_source,name,body,initial)=>{
     if(!state)state=initial;
     audit.push({role,name,action:body.action,revision:body.expectedRevision,observed:state.revision});
     if(name==='legacyTournamentManager'&&body.action==='get_state'){
       if(body.sportingOnly)return {data:{success:true,revision:state.revision,...(body.clientRevision===state.revision?{unchanged:true}:{state})}};
       return {data:{success:true,tournament:{...event,tournival_state:JSON.stringify(state)},players:ids.map(id=>({id,full_name:names[id]}))}};
     }
     if(name==='tournivalHostAccess'&&body.action==='get')return {data:{success:true,event,role:'delegated_host',permissions:{score:true,courts:true},state,playerMap:names}};
     if(name==='tournivalPublicRead')return {data:{success:true,event,state,playerMap:names,revision:state.revision}};
     if(name==='tournivalPlayerPortal')return {data:{success:true,event,stage:'live',player:{id:ids[0],name:names[ids[0]],checkedIn:true},matches:state.matches.filter(m=>[...m.teamA,...m.teamB].includes(ids[0])),allMatches:state.matches,displayNames:names,bracket:[],knockout:[],revision:state.revision}};
     const writing=(name==='legacyTournamentManager'&&body.action==='update_tournival')||(name==='tournivalHostAccess'&&body.action==='save');
     if(!writing)throw Error('Unhandled fixture operation '+name+'/'+body.action);
     await new Promise(resolve=>setTimeout(resolve,role==='host-b'?560:380));
     if(role==='host-b'&&dropB){dropB=false;audit.push({role,outcome:'dropped'});return {error:'Connection interrupted',status:503};}
     if(body.expectedRevision!==state.revision){audit.push({role,outcome:'conflict'});return {error:'Stale version, refresh state',status:409};}
     state={...JSON.parse(body.stateJson??body.tournival_state),revision:state.revision+1};
     return {data:{success:true,revision:state.revision},state};
   });
   await context.route('**/*',async route=>{
     const url=new URL(route.request().url());
     if(url.hostname!=='127.0.0.1')return route.abort();
     const organiser=url.pathname.endsWith('/tournivalHostHarness.jsx');
     if(!organiser&&!url.pathname.endsWith('/tournivalPublicHarness.jsx'))return route.continue();
     const response=await route.fetch();
     const source=await response.text();
     const needle=organiser?'async (name, payload) => {':'async (name, body) => {';
     if(!source.includes(needle))throw Error('Harness injection point not found: '+url.pathname);
     const injection=organiser?
       `if(name==='legacyTournamentManager'&&['get_state','update_tournival'].includes(payload.action)){
          const shared=await window.matchdayShared(name,payload,currentState);
          if(shared.error)throw Object.assign(Error(shared.error),{response:{status:shared.status}});
          if(shared.state){currentState=shared.state; updateParent(prev=>({...prev,tournival_state:JSON.stringify(currentState),status:currentState.status}));}
          return {data:shared.data};
        }`:
       `const shared=await window.matchdayShared(name,body,hostState);
        if(shared.error)throw Object.assign(Error(shared.error),{response:{status:shared.status}});
        return {data:shared.data};`;
     const changed=source.replace(needle,needle+injection);
     await route.fulfill({response,body:changed});
   });
   const page=await context.newPage();
   const path=role==='organiser'?'tournivalHostHarness.html?timed-organiser=1':'tournivalPublicHarness.html?kind='+(role.startsWith('host')?'host&timed-wave=qualification':role);
   await page.goto('/e2e/'+path);
   return page;
 };
 try{
   const admin=await boot('organiser');
   const start=admin.getByTestId('tournival-start-round');
   await expect(start).toBeVisible();
   // Initialise the fixture from the organiser's own canonical event state.
   await start.click();
   await expect.poll(()=>state?.matches.filter(match=>match.actualMatchStartedAt!=null).length).toBe(4);
   const [a,b,player,hall]=await Promise.all(['host-a','host-b','player','hall'].map(boot));
   await expect(player.getByText('Shared Synthetic Tournival',{exact:false}).first()).toBeVisible();
   await expect(hall.getByText('Shared Synthetic Tournival',{exact:false}).first()).toBeVisible();
   const card=(page,n)=>page.locator('article').filter({has:page.getByRole('heading',{name:'Court '+n,exact:true})});
   const ac=card(a,1),bc=card(b,2);
   for(const [court,left,right] of [[ac,'9','6'],[bc,'10','7']]){
     await court.getByLabel(/A score/).fill(left);
     await court.getByLabel(/B score/).fill(right);
   }
   const save=court=>court.getByRole('button',{name:'Save Score & End Match',exact:true});
   await Promise.all([save(ac).click(),save(bc).click()]);
   await expect.poll(()=>state.matches.filter(m=>m.result).map(m=>[m.result.scoreA,m.result.scoreB]).sort()).toEqual([[10,7],[9,6]]);
   expect(audit.some(entry=>entry.role==='host-b'&&entry.outcome==='dropped')).toBe(true);
   expect(audit.some(entry=>entry.role==='host-b'&&entry.outcome==='conflict')).toBe(true);
   await Promise.all([
     expect(hall.getByText('9 – 6',{exact:true}).first()).toBeVisible({timeout:18000}),
     expect(hall.getByText('10 – 7',{exact:true}).first()).toBeVisible({timeout:18000}),
     expect.poll(()=>audit.some(entry=>entry.role==='player'&&entry.observed===4),{timeout:22000}).toBe(true)
   ]);
   for(const role of Object.keys(seats))expect(audit.some(entry=>entry.role===role)).toBe(true);
 }finally{
   console.log('fixture calls:',JSON.stringify(audit));
   await Promise.allSettled(Object.values(seats).map(context=>context.close()));
 }
});
