import React from 'react';
import {Button} from '@/components/ui/button';
import {swapRoundPlayers,validateDraw} from '@/lib/tournivalDrawEditor';
import {generateQualificationFixtures,checkFairness} from '@/lib/tournivalEngine';
export default function TournivalDrawEditor({state,playerMap,onSave}){
 const [draft,setDraft]=React.useState(state.rounds),[history,setHistory]=React.useState([]),[selected,setSelected]=React.useState(null),[busy,setBusy]=React.useState(false),[error,setError]=React.useState('');
 const [savedSignature,setSavedSignature]=React.useState(null);
 const signature=JSON.stringify(state.rounds),draftSignature=JSON.stringify(draft);
 React.useEffect(()=>{setDraft(state.rounds);setHistory([]);setSelected(null)},[signature]);
 const errors=validateDraw(draft,state.playerIds,state.qualificationGames||4);
 const change=next=>{setHistory(h=>[...h,draft]);setDraft(next);setSelected(null)};
 const click=(r,id)=>{if(selected?.r===r&&selected.id!==id)change(swapRoundPlayers(draft,r,selected.id,id));else setSelected(selected?.id===id&&selected?.r===r?null:{r,id})};
 return <section className="border rounded-xl p-3 space-y-3"><h3 className="font-bold">Qualification draw editor</h3><p className="text-sm">Tap two players in the same round to swap. Save after all rounds validate. Publishing locks the draw.</p>
 {draft.map(r=><div key={r.roundNumber} className="space-y-2"><h4 className="font-semibold border-b pb-1">Round {r.roundNumber}</h4><div className="grid sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">{r.courts.map(c=><div key={c.courtNumber} className="border rounded-xl p-2 space-y-2"><p className="font-semibold">Match {c.courtNumber}</p>{[c.teamA,c.teamB].map((team,i)=><React.Fragment key={i}>{i===1&&<p className="text-center text-xs font-bold">VS</p>}<div aria-label={'Team '+(i===0?'A':'B')} className={'rounded p-2 space-y-1 '+(i===0?'bg-sky-100 text-sky-950':'bg-amber-100 text-amber-950')}><p className="text-xs font-semibold">Team {i===0?'A':'B'}</p>{team.map(id=><Button key={id} className="w-full min-h-10" variant={selected?.r===r.roundNumber&&selected.id===id?'default':'outline'} onClick={()=>click(r.roundNumber,id)}>{playerMap[id]||id}</Button>)}</div></React.Fragment>)}</div>)}</div></div>)}
 <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!history.length||busy} onClick={()=>{setDraft(history.at(-1));setHistory(h=>h.slice(0,-1));setSelected(null)}}>Undo</Button><Button variant="outline" disabled={busy} onClick={()=>change(generateQualificationFixtures(state.seedOrder||state.playerIds,state.numCourts,state.qualificationGames||4))}>Restore recommended draw</Button><Button disabled={busy||!!errors.length||savedSignature===draftSignature} onClick={async()=>{setBusy(true);setError('');try{await onSave(draft);setSavedSignature(draftSignature)}catch(e){setError(e.message)}finally{setBusy(false)}}}>{busy?'Saving draw…':'Validate & save draw'}</Button></div>
 {savedSignature===draftSignature&&<p role="status">Draw validated and saved. Publish fixtures when ready to lock the draw.</p>}
 <p role="status">{errors.length?errors.map(e=>Object.keys(playerMap).reduce((s,id)=>s.replaceAll(id,playerMap[id]),e)).join('; '):'Valid draw — '+checkFairness(draft).filter(x=>x.type==='repeated_matchup').length+' repeated opponent combinations (advisory)'}</p>{error&&<p role="alert">{error}</p>}</section>
}
