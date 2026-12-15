import React,{useState} from 'react';
import {Button} from '@/components/ui/button';
import KotcCourtLayoutEditor from '@/components/sporting/KotcCourtLayoutEditor';

export default function SocialKnockoutReview({pending,names,saving,onPublish}){
 const initial=pending.draft.map(m=>[m.pair1.player1.id,m.pair1.player2.id,m.pair2.player1.id,m.pair2.player2.id]);
 const [draft,D]=useState(initial),[selected,S]=useState(null),[locks,L]=useState([]);
 const key=ids=>[...ids].sort().join('|');
 const lockFor=ids=>locks.includes(key(ids));
 const ordered=draft.flatMap((m,r)=>m.map((id,s)=>({id:r+':'+s,participant_id:id,ladder_court_rank:r+1,team_side:s<2?'A':'B',slot_number:s+1})));
 const click=id=>{
  if(saving||selected===id){S(null);return;}
  if(!selected){S(id);return;}
  const [a,x]=selected.split(':').map(Number),[b,y]=id.split(':').map(Number);
  const m=draft.map(row=>[...row]),u=x-x%2,v=y-y%2;
  if(lockFor(m[a].slice(u,u+2))||lockFor(m[b].slice(v,v+2))){
   if(a!==b||u!==v){const pair=m[a].slice(u,u+2);m[a].splice(u,2,...m[b].slice(v,v+2));m[b].splice(v,2,...pair);}
  }else [m[a][x],m[b][y]]=[m[b][y],m[a][x]];
  D(m);S(null);
 };
 return <section className="space-y-3 rounded-2xl border bg-card p-4">
  <h2 className="text-xl font-black">Review knockout draft</h2>
  <p>These pairings stay private until you publish them.</p>
  <KotcCourtLayoutEditor editorId="knockout" ordered={ordered} draft={Object.fromEntries(ordered.map(s=>[s.id,s.participant_id]))} selected={selected?{id:selected,type:'court'}:null} bench={[]} names={names} courts={draft.map((_,j)=>j+1)} moveWholeCourt={(a,b)=>{if(saving)return;const m=[...draft];m.splice(b,0,m.splice(a,1)[0]);D(m);S(null);}} clickCourt={click} lockFor={lockFor} pairKey={key} togglePair={ids=>{const k=key(ids);L(old=>old.includes(k)?old.filter(x=>x!==k):[...old,k]);S(null);}} saving={saving} showCrown={false} testPrefix="social-knockout" slotLabel={(slot,id)=>names[id]+' · Match '+slot.ladder_court_rank+' · Team '+slot.team_side} courtLabel={rank=>'Proposed match '+rank}/>
  <Button disabled={saving} onClick={()=>onPublish(draft)}>Save &amp; publish knockouts</Button>
 </section>;
}
