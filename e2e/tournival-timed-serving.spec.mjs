import {test,expect} from '@playwright/test';
import {knockoutOperation} from '../base44/functions/tournivalHostAccess/knockoutOperation.ts';
import {validateTournivalStateTransition} from '../base44/functions/tournivalHostAccess/tournivalStateValidation.ts';
import {playerSport} from '../base44/functions/tournivalPlayerPortal/playerSport.ts';

for(const width of [390,1280])test('qualification '+width+'px: equal score stays blocked until choosing the serving team',async({page})=>{
 await page.route(/^https?:\/\//,r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.setViewportSize({width,height:844});
 await page.goto('/e2e/tournivalLiveHarness.html');
 await page.getByRole('button',{name:'Retry automatic allocation'}).click();
 const court=page.getByTestId('court-1');
 await court.getByRole('button',{name:'Start Match',exact:true}).click();
 await court.getByRole('textbox',{name:/A score/}).fill('7');
 await court.getByRole('textbox',{name:/B score/}).fill('7');
 const submit=court.getByRole('button',{name:'Save Score & End Match'});
 await expect(submit).toBeDisabled();
 await court.getByRole('button',{name:'Team B serving at horn'}).click();
 await expect(court.getByText('serving at horn',{exact:false}).last()).toBeVisible();
 await court.getByRole('textbox',{name:/A score/}).fill('8');
 await expect(submit).toBeEnabled();
 await court.getByRole('textbox',{name:/A score/}).fill('7');
 await expect(submit).toBeDisabled();
 await court.getByRole('button',{name:'Team B serving at horn'}).click();
 await submit.click();
 const saved=page.locator('article').filter({hasText:'Result saved — Court 1'});
 await expect(saved.getByText('Team B won by serving at the horn.')).toBeVisible();
 await expect(saved.getByText('7',{exact:true})).toHaveCount(2);
});

test('points qualification does not offer a serving-side selector or save a tie',async({page})=>{
 await page.route(/^https?:\/\//,r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.goto('/e2e/tournivalLiveHarness.html?format=first_11_by1');
 await page.getByRole('button',{name:'Retry automatic allocation'}).click();
 const court=page.getByTestId('court-1');
 await court.getByRole('button',{name:'Start Match',exact:true}).click();
 await court.getByRole('textbox',{name:/A score/}).fill('10');
 await court.getByRole('textbox',{name:/B score/}).fill('10');
 await expect(court.getByRole('button',{name:'Team B serving at horn'})).toHaveCount(0);
 const submit=court.getByRole('button',{name:'Save Score & End Match'});
 await expect(submit).toBeDisabled();
 await court.getByRole('textbox',{name:/B score/}).fill('11');
 await expect(submit).toBeEnabled();
});

for (const mode of ['manual','referee'])test('timed medal '+mode+' records the genuine score and advances the serving team on the player link',async({context})=>{
 const ids=Array.from({length:8},(_,i)=>'p'+i),names=Object.fromEntries(ids.map((id,i)=>[id,'Player '+(i+1)]));
 const pair=n=>({seed:n/2+1,player1:{id:ids[n],name:names[ids[n]]},player2:{id:ids[n+1],name:names[ids[n+1]]}});
 const pairs=[0,2,4,6].map(pair);
 const gold={id:'f',stage:'Final',label:'Gold',court:1,actualMatchStartedAt:Date.now()-620000,pair1:pairs[0],pair2:pairs[1],result:null};
 const bronze={id:'b',stage:'3rd',label:'Bronze',court:2,actualMatchStartedAt:Date.now()-940000,finishedAt:Date.now()-30000,pair1:pairs[2],pair2:pairs[3],result:{scoreA:11,scoreB:8,winner:'A'}};
 const event={id:'timed-test',name:'Isolated timed medal test',status:'In Progress'};
 const format=mode==='referee'?'timed_10':'timed_15';
 let state={revision:12,actualStartedAt:Date.now()-620000,status:'Group Complete',numCourts:3,numRounds:3,matchFormat:format,matches:[],rounds:[],knockoutState:{currentStage:'Final',pairs,bracket:[gold,bronze]}};
 let calls=[];
 await context.route(/^https?:\/\//,async route=>{
  const u=new URL(route.request().url());
  if(u.hostname!=='127.0.0.1')return route.abort();
  if(u.pathname!=='/__referee_fast_mock')return route.continue();
  const {name,body,viewer}=route.request().postDataJSON();
  const result=(data,status=200)=>route.fulfill({status,json:data});
  if(name==='tournivalPlayerPortal'){
   const stage=state.knockoutState.bracket.every(m=>m.result)?'results':'knockout';
   return result({success:true,event,stage,player:{id:ids[2],name:names[ids[2]]},displayNames:names,...playerSport(state,stage,ids[2])});
  }
  if(body.action==='get')return result({success:true,event,state,playerMap:names});
  if(body.action==='knockout'){
   try{
    calls.push(body);
    expect(body.expectedRevision).toEqual(state.revision);
    const next=knockoutOperation(state,body,viewer);
    expect(validateTournivalStateTransition(state,next,{playerIds:ids}).valid).toEqual(true);
    state={...next,revision:state.revision+1};
    return result({success:true,state,revision:state.revision});
   }catch(e){return result({error:e.message},409);}
  }
  return result({error:'Unexpected synthetic route'},400);
 });
 const phone=await context.newPage();await phone.setViewportSize({width:390,height:844});
 const url='/e2e/tournivalRefereeFastHarness.html';
 await phone.goto(url+'?kind=live&id=phone'+(mode==='referee'?'&referee=f':''));
 if(mode==='referee'){
  await expect(phone.getByText('10-minute timed match. Stop scoring at the horn.')).toBeVisible();
  await expect(phone.getByRole('button',{name:'Win by 1',exact:true})).toHaveCount(0);
  await phone.getByRole('button',{name:'Start Refereeing'}).click();
  await expect(phone.getByText('10-minute timed match',{exact:true})).toBeVisible();
  await phone.getByRole('button',{name:'Add point to pair A'}).click();
  await phone.getByRole('button',{name:'Add point to pair B'}).click();
  await expect(phone.getByText('Score synchronised',{exact:true})).toBeVisible();
  await phone.getByRole('button',{name:'Horn sounded — stop scoring'}).click();
  await expect(phone.getByText('Score at the horn: 1–1')).toBeVisible();
  await expect(phone.getByRole('button',{name:'Add point to pair B'})).toBeDisabled();
  const submit=phone.getByRole('button',{name:'Confirm & Submit Result'});
  await expect(submit).toBeDisabled();
  await phone.getByRole('button',{name:'Team B serving at horn'}).click();
  phone.once('dialog',dialog=>dialog.accept());
  await submit.click();
  await expect(phone.getByText('Team B won by serving at the horn.')).toBeVisible();
 }else{
  const court=phone.locator('article').filter({hasText:'Court 1 · Gold'});
  await court.getByRole('textbox',{name:'Pair 1 score'}).fill('1');
  await court.getByRole('textbox',{name:'Pair 2 score'}).fill('1');
  const submit=court.getByRole('button',{name:'Save Score & End Match'});
  await expect(submit).toBeDisabled();
  await court.getByRole('button',{name:'Team B serving at horn'}).click();
  await submit.click();
  await expect(court.getByText('Team B won by serving at the horn.')).toBeVisible();
 }
 expect(calls.at(-1).servingSideAtHorn).toBe('B');
 expect(state.knockoutState.bracket[0].result).toEqual({scoreA:1,scoreB:1,winner:'B',method:'timed_serving_tiebreak',servingSideAtHorn:'B'});
 const player=await context.newPage();
 await player.goto(url+'?kind=player&id=viewer');
 await expect(player.getByText('Congratulations — Gold medal winner!',{exact:true})).toBeVisible();
 await expect(player.getByText('Player 3 & Player 4 won by serving at the horn.',{exact:true}).first()).toBeVisible();
});

