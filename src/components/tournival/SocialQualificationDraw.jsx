import React,{useState} from 'react';
import {Button} from '@/components/ui/button';
import KotcCourtLayoutEditor from '@/components/sporting/KotcCourtLayoutEditor';
const flat=w=>w.courts.map(m=>[...m.teamA,...m.teamB]);
const key=ids=>[...ids].sort().join('|');
export default function SocialQualificationDraw({state,saving,save,goLive}){
 const [active,A]=useState(null),[draft,D]=useState({}),[select,S]=useState(null),[locks,L]=useState({});
 const waves=state.waves.filter(w=>w.type==='qualification');
 const i=active??Math.min(state.index,waves.length-1), w=waves[i], source=draft[i]??flat(w);
 const editable=i>state.index||i===state.index&&!state.current;
 const bench=state.ids.filter(id=>!source.flat().includes(id));
 const replace=matrix=>D(old=>({...old,[i]:matrix}));
 const lockFor=ids=>!!locks[i]?.[key(ids)];
 const click=(type,id)=>{
  if(saving||!editable)return;
  if(!select||select.type===type&&type==='bench'){S({type,id});return;}
  if(select.type===type&&select.id===id){S(null);return;}
  const matrix=source.map(row=>[...row]);
  const slot=(kind,k)=>{if(kind==='bench')return {player:k};const [r,s]=k.split(':').map(Number);return {r,s,player:matrix[r][s],locked:lockFor(matrix[r].slice(s<2?0:2,s<2?2:4))};};
  const a=slot(select.type,select.id),b=slot(type,id);
  if(a.locked||b.locked){S({type,id});return;}
  if(a.r!==undefined)matrix[a.r][a.s]=b.player;
  if(b.r!==undefined)matrix[b.r][b.s]=a.player;
  replace(matrix);S(null);
 };
 const counts=Object.fromEntries(state.ids.map(id=>[id,0])), pairs={};
 waves.forEach((v,j)=>(draft[j]??flat(v)).forEach(players=>{players.forEach(id=>counts[id]++);for(const p of [players.slice(0,2),players.slice(2)]){const k=key(p);pairs[k]=(pairs[k]??0)+1;}}));
 const unequal=state.ids.filter(id=>counts[id]!==Number(state.settings.games));
 const ordered=source.flatMap((row,r)=>row.map((id,s)=>({id:r+':'+s,participant_id:id,ladder_court_rank:r+1,team_side:s<2?'A':'B',slot_number:s+1})));
 const changed=Object.keys(draft).length>0;
 return <section className="space-y-3 rounded-2xl border bg-card p-4" aria-label="Qualification draw">
  <h2 className="text-xl font-black">Qualification draw</h2>
  <p>{waves.length} waves · {state.settings.games} games per player · {state.effectiveCourts} courts</p>
  <div className="flex flex-wrap gap-2" aria-label="Qualification waves">{waves.map((v,j)=><Button key={v.title} variant={i===j?'default':'outline'} aria-pressed={i===j} onClick={()=>{A(j);S(null);}}>{v.title}{j===state.index?(state.current?' · Playing now':' · Up next'):j<state.index?' · Finished':''}</Button>)}</div>
  <p>{source.flat().length} on court · {bench.length} sitting out{bench.length?': '+bench.map(id=>state.guests[id]).join(', '):''}</p>
  {editable?<KotcCourtLayoutEditor editorId={i+1} ordered={ordered} draft={Object.fromEntries(ordered.map(slot=>[slot.id,slot.participant_id]))} selected={select} bench={bench.map(id=>({id,display_name:state.guests[id]}))} names={state.guests} courts={source.map((_,j)=>j+1)} moveWholeCourt={(a,b)=>{if(saving)return;const m=[...source];m.splice(b,0,m.splice(a,1)[0]);replace(m);S(null);}} clickCourt={id=>click('court',id)} clickBench={id=>click('bench',id)} lockFor={lockFor} pairKey={key} togglePair={ids=>{L(old=>({...old,[i]:{...old[i],[key(ids)]:!old[i]?.[key(ids)]}}));S(null);}} saving={saving} showCrown={false} testPrefix="social-draw" slotLabel={(slot,id)=>state.guests[id]+' · Court '+slot.ladder_court_rank+' · Team '+slot.team_side} slotIssue={slot=>{const [r,s]=slot.id.split(':').map(Number);return pairs[key(source[r].slice(s<2?0:2,s<2?2:4))]>1?{severity:'advisory',labels:['Repeated partner']}:null;}}/>
   :<><p>This wave is no longer editable.</p>{source.map((ids,j)=><p key={j}>Court {j+1}: {ids.slice(0,2).map(id=>state.guests[id]).join(' & ')} vs {ids.slice(2).map(id=>state.guests[id]).join(' & ')}</p>)}</>}
  {unequal.length>0&&<p role="status">Balance the games before saving: {unequal.map(id=>state.guests[id]+' ('+counts[id]+')').join(', ')}. Swap across a second unstarted wave.</p>}
  {changed&&<div className="flex flex-wrap gap-2"><Button disabled={saving||!!unequal.length} onClick={async()=>{if(await save(Object.entries(draft).map(([index,players])=>({index:Number(index),players}))))D({});}}>Save draw changes</Button><Button variant="outline" onClick={()=>{D({});S(null);}}>Discard unsaved changes</Button></div>}
  {state.slots.filter(s=>!state.waves.some(w=>w.type===s.type)).map(s=><p key={s.type}>{({quarter:'Quarter-finals',semi:'Semi-finals',medals:s.matches>1?'Gold final and bronze playoff':'Final'})[s.type]} · {s.matches} match{s.matches===1?'':'es'} · pairs to be decided</p>)}
  <Button disabled={changed||saving} onClick={goLive}>Continue to live scoring</Button>
 </section>;
}
