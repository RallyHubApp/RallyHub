import React,{useState} from 'react';
import {Button} from '@/components/ui/button';
import TournivalSeedOrder from '@/components/tournival/TournivalSeedOrder';
import {effectiveSocialSeedMode,socialSeedsConfirmed} from '@/lib/socialTournivalExperience.mjs';

export default function SocialSeedSetup({state,saving,act}){
 const confirmed=socialSeedsConfirmed(state);
 const [draft,D]=useState(null), [assigned,A]=useState(null);
 const editable=!state.current&&!state.done&&!state.pendingKnockout&&state.index===0;
 const order=draft??(confirmed?state.originalSeedOrder:[...state.ids].sort((a,b)=>state.guests[a].localeCompare(state.guests[b],'en-IE')));
 const marked=assigned??new Set(confirmed?state.ids:[]);
 const mode=effectiveSocialSeedMode(state);
 const onRank=(next,id)=>{D(next);A(new Set([...marked,id]));};
 const confirm=async()=>{
  if(await act('confirm_seed_order',{order,reviewed:[...marked],confirmed:true})){D(null);A(null);}
 };
 return <section className="space-y-3 rounded-2xl border bg-card p-4" aria-label="Manual original seeds">
  <h2 className="text-xl font-black">Knockout seeding</h2>
  <p>Standings decide who qualifies. To use the 75/25 blend for pairing, assign every original seed, then confirm the numbered list.</p>
  {!confirmed&&state.settings.seedMode==='blend'&&<p role="status">No manual seeds were confirmed for this event. New knockout drafts use standings only.</p>}
  {editable&&(draft||!confirmed)&&<p role="status">{marked.size} of {state.ids.length} seeds assigned. Unsaved changes do not affect the draw.</p>}
  <TournivalSeedOrder orderedPlayers={order.map(id=>({id,full_name:state.guests[id]}))} locked={false}
    isAdmin={editable} confirmed={confirmed&&!draft} confirming={saving} manualAssigned={marked}
    manuallyReady={marked.size===state.ids.length} onReorder={onRank} onConfirm={confirm}/>
  <div className="flex flex-wrap gap-2">
   <Button variant={mode==='standings'?'default':'outline'} aria-pressed={mode==='standings'}
     disabled={!editable||saving||mode==='standings'} onClick={()=>act('set_seed_mode',{mode:'standings'})}>Standings only</Button>
   <Button variant={mode==='blend'?'default':'outline'} aria-pressed={mode==='blend'}
     disabled={!editable||saving||mode==='blend'||!confirmed||!!draft} onClick={()=>act('set_seed_mode',{mode:'blend'})}>75% original seeds · 25% standings</Button>
  </div>
  {!editable&&<p>Original seeds and the pairing rule cannot be changed after play starts.</p>}
 </section>;
}
