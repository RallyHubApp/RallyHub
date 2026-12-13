import React from 'react';
import KotcCourtLayoutEditor from '@/components/sporting/KotcCourtLayoutEditor';
import {courtPairKey} from '@/lib/tournivalQualificationCourtEditor';

export default function TournivalKnockoutCourtBoard({bracket,assignments,courtCount,stage,onMove}){
 const [saving,setSaving]=React.useState(false),[error,setError]=React.useState('');
 const current=bracket.filter(m=>assignments.get(m.id)!=null&&!m.result);
 const eligible=current.filter(m=>m.actualMatchStartedAt==null&&!m.refereeScore);
 if(!eligible.length||courtCount<2)return null;
 const names={},matchByCourt=new Map(),disabled=new Set();
 const ordered=current.flatMap(m=>{
  const rank=assignments.get(m.id);matchByCourt.set(rank,m);
  if(!eligible.includes(m))disabled.add(rank);
  return [m.pair1,m.pair2].flatMap((p,j)=>[p?.player1,p?.player2].flatMap((p,i)=>{
   if(!p?.id)return [];
   names[p.id]=p.name||'Name to confirm';
   return [{id:[m.id,j,i].join(':'),participant_id:p.id,ladder_court_rank:rank,team_side:j?'B':'A',slot_number:i+1}];
  }));
 });
 const move=async(from,to)=>{
  if(saving||disabled.has(from+1)||disabled.has(to+1)||!matchByCourt.has(from+1)||from===to)return;
  setSaving(true);setError('');try{await onMove(from+1,to+1);}catch(e){setError(e.message||'Court move was not saved.');}finally{setSaving(false);}
 };
 return <details className="glass rounded-xl p-3" aria-label="Knockout court editor">
  <summary className="font-semibold cursor-pointer">Arrange knockout courts</summary>
  <div className="mt-2 space-y-3">
   <p className="text-sm">Pairs that qualified stay together. Move a whole match before it starts; the result path stays the same.</p>
   <KotcCourtLayoutEditor session={{}} editorId={'stage-'+stage} ordered={ordered} draft={Object.fromEntries(ordered.map(s=>[s.id,s.participant_id]))}
    bench={[]} names={names} courts={Array.from({length:courtCount},(_,i)=>i+1)} moveWholeCourt={move}
    pairKey={courtPairKey} lockFor={ids=>ids.length===2} pairBusyKey="" testPrefix="tournival" showCrown={false}
    fixedPairs protectCourt={rank=>disabled.has(rank)||!matchByCourt.has(rank)} saving={saving}
    courtLabel={rank=>'Court '+rank+(matchByCourt.has(rank)?' · '+matchByCourt.get(rank).label:' · available')}/>
   {error&&<p role="alert">{error}</p>}
  </div>
 </details>;
}
