import React,{useState} from 'react';
import {Button} from '@/components/ui/button';
import TournivalSeedOrder from '@/components/tournival/TournivalSeedOrder';
import {effectiveSocialSeedMode,socialSeedsConfirmed} from '@/lib/socialTournivalExperience.mjs';

export default function SocialSeedSetup({state,saving,act,onCreate}){
 const confirmed=socialSeedsConfirmed(state);
 const [draft,D]=useState(null);
 const editable=!state.current&&!state.rollingQualification&&!state.done&&!state.pendingKnockout&&state.index===0;
 const currentOrder=confirmed?state.originalSeedOrder:[...state.ids].sort((a,b)=>state.guests[a].localeCompare(state.guests[b],'en-IE'));
 const order=draft??currentOrder;
 const mode=effectiveSocialSeedMode(state);
 const onRank=next=>D(next.every((id,i)=>id===currentOrder[i])?null:next);
 const confirm=async()=>{
  if(await act('confirm_seed_order',{order,reviewed:order,confirmed:true}))D(null);
 };
 return <section className="space-y-3 rounded-2xl border bg-card p-3 sm:p-4" aria-label="Manual original seeds">
  <h2 className="text-xl font-black">Knockout seeding</h2>
  <p>Standings decide who qualifies. To use the 75/25 blend for pairing, save the seed order shown below. Change only the positions you want to move.</p>
  {!confirmed&&state.settings.seedMode==='blend'&&<p role="status">No manual seeds were confirmed for this event. New knockout drafts use standings only.</p>}
  {editable&&(draft||!confirmed)&&<p role="status">{draft?'Unsaved seed order. Save to apply your changes.':'Starting order shown A–Z. It is not used for seeding until you save it.'}</p>}
  <TournivalSeedOrder orderedPlayers={order.map(id=>({id,full_name:state.guests[id]}))} locked={false}
    isAdmin={editable} confirmed={confirmed&&!draft} confirming={saving} manualAssigned={new Set(state.ids)} quickSave compactRows
    onReorder={onRank} onConfirm={confirm}/>
  <div className="flex flex-wrap gap-2">
   <Button variant={mode==='standings'?'default':'outline'} aria-pressed={mode==='standings'}
     disabled={!editable||saving||mode==='standings'} onClick={()=>act('set_seed_mode',{mode:'standings'})}>Standings only</Button>
   <Button variant={mode==='blend'?'default':'outline'} aria-pressed={mode==='blend'}
     disabled={!editable||saving||mode==='blend'||!confirmed||!!draft} onClick={()=>act('set_seed_mode',{mode:'blend'})}>75% original seeds · 25% standings</Button>
  </div>
  {onCreate&&<div className="space-y-2 border-t pt-3">
   <p>{confirmed?'Your seed order is saved. Create the draw when you’re ready.':'Save original seeds above, or continue with standings only.'}</p>
   <div className="flex flex-wrap gap-2">
    {confirmed?<Button type="button" className="min-h-11" disabled={saving||!!draft} onClick={()=>onCreate(false)}>Create the draw</Button>:
     <Button type="button" className="min-h-11" disabled={saving||!!draft} onClick={()=>onCreate(true)}>Continue without seeds</Button>}
    {draft&&<Button type="button" variant="outline" disabled={saving} onClick={()=>D(null)}>Discard unsaved seed changes</Button>}
   </div>
  </div>}
  {!editable&&<p>Original seeds and the pairing rule cannot be changed after play starts.</p>}
 </section>;
}
