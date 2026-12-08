import React from 'react';
import {Button} from '@/components/ui/button';
import {swapRoundPlayers,validateDraw} from '@/lib/tournivalDrawEditor';
import {generateQualificationFixtures,checkFairness} from '@/lib/tournivalEngine';
export default function TournivalDrawEditor({state,playerMap,onSave}){
 const [draft,setDraft]=React.useState(state.rounds),[history,setHistory]=React.useState([]),[selected,setSelected]=React.useState(null),[busy,setBusy]=React.useState(false),[error,setError]=React.useState('');
 const signature=JSON.stringify(state.rounds);
 React.useEffect(()=>{setDraft(state.rounds);setHistory([]);setSelected(null)},[signature]);
 const errors=validateDraw(draft,state.playerIds,state.qualificationGames||4);
 const change=next=>{setHistory(h=>[...h,draft]);setDraft(next);setSelected(null)};
 const click=(r,id)=>{if(selected?.r===r&&selected.id!==id)change(swapRoundPlayers(draft,r,selected.id,id));else setSelected(selected?.id===id&&selected?.r===r?null:{r,id})};
 return <section className="border rounded-xl p-3 space-y-3"><h3 className="font-bold">Qualification draw editor</h3><p className="text-sm">Tap two players in the same round to swap. Save only after all four rounds validate.</p>
 {draft.map(r=><div key={r.roundNumber}><h4 className="font-semibold">Round {r.roundNumber}</h4><div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2">{r.courts.map(c=><div key={c.courtNumber} className="border rounded p-2"><p>Match {c.courtNumber}</p>{[c.teamA,c.teamB].map((team,i)=><div key={i} className="border-t py-1">{team.map(id=><Button key={id} className="w-full min-h-10" variant={selected?.r===r.roundNumber&&selected.id===id?'default':'outline'} onClick={()=>click(r.roundNumber,id)}>{playerMap[id]||id}</Button>)}</div>)}</div>)}</div></div>)}
 <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!history.length||busy} onClick={()=>{setDraft(history.at(-1));setHistory(h=>h.slice(0,-1));setSelected(null)}}>Undo</Button><Button variant="outline" disabled={busy} onClick={()=>change(generateQualificationFixtures(state.seedOrder||state.playerIds,state.numCourts,state.qualificationGames||4))}>Restore recommended draw</Button><Button disabled={busy||!!errors.length} onClick={async()=>{setBusy(true);setError('');try{await onSave(draft)}catch(e){setError(e.message)}finally{setBusy(false)}}}>Validate & save draw</Button></div>
 <p role="status">{errors.length?errors.map(e=>Object.keys(playerMap).reduce((s,id)=>s.replaceAll(id,playerMap[id]),e)).join('; '):'Valid draw — '+checkFairness(draft).filter(x=>x.type==='repeated_matchup').length+' repeated opponent combinations (advisory)'}</p>{error&&<p role="alert">{error}</p>}</section>
}
