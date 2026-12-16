import {makeSocialTrialService} from '../../src/lib/socialTournivalTrialService.mjs';
export const owner={id:'platform-test-owner',role:'admin',email:'admin@example.invalid'};
export const allowed={id:'trial-test-host',role:'user',email:'host@example.invalid'};
export const stranger={id:'unrelated-test-user',role:'user',email:'other@example.invalid'};
const frozen=Date.parse('2026-12-11T16:55:00Z');
export function makeSocialTrialFixture({dropGuestInsert=false}={}){
 const rows=new Map(), approvals=new Map();
 let time=frozen,lookup=0;
 const find=key=>{lookup++;return structuredClone(rows.get(key)||null);};
 const handle=makeSocialTrialService({
  clock:()=>time,findEvent:slug=>find(slug),
  findApproval:async account=>approvals.get(account)||null,
  writeApproval:async(account,decision)=>approvals.set(account,decision),
  listApprovedHosts:async()=>[allowed,stranger].filter(account=>approvals.get(account.id)==='approved'),
  listHosted:async id=>structuredClone([...rows.values()].filter(row=>row.host_user_id===id)),
  findPlayerEvent:hash=>{lookup++;return structuredClone([...rows.values()].find(x=>x.player_hash===hash)||null);},
  insert:row=>{if(dropGuestInsert&&!row.rehearsal)throw Error('Ambiguous guest insert');rows.set(row.event_slug,structuredClone(row));return structuredClone(row);},
  saveIfCurrent:(row,patch,requestTime)=>{
   const current=rows.get(row.event_slug);
   if(!current||current.revision!==row.revision||current.expiration_ms<=requestTime||current.revoked)return false;
   rows.set(row.event_slug,{...current,...structuredClone(patch)});return true;
  },
  findOneAccount:email=>email===allowed.email?allowed:email===stranger.email?stranger:null,
 });
 return {rows,handle,findCount:()=>lookup,advance:ms=>{time+=ms;}};
}
