import React,{useState} from 'react';
import {Button} from '@/components/ui/button';
import {Minus,Plus,ArrowLeftRight,Undo2} from 'lucide-react';
export default function TournivalRefereeScorer({match,busy,error,onExit,onAction}){
 const [swapped,setSwapped]=useState(false),[notice,setNotice]=useState(''),[pending,setPending]=useState(false);
 const r=match.refereeScore||{scoreA:0,scoreB:0};
 const act=async(kind,side)=>{if(pending||busy)return;setPending(true);setNotice('');try{await onAction(kind,side);navigator.vibrate?.(25);}catch(e){setNotice(/429|rate.limit/i.test(e.message)?'Connection busy — check the confirmed score before retrying.':e.message);}finally{setPending(false)}};
 const sides=[['A',match.pair1,r.scoreA],['B',match.pair2,r.scoreB]];
 return <main className="min-h-screen bg-background text-foreground p-3"><div className="max-w-xl mx-auto space-y-4"><header className="text-center"><h1 className="text-xl font-bold">{match.stage==='Final'?'Final — Gold / Silver':'Bronze playoff'}</h1><p>Court {match.court}</p></header>
 {!r.actor&&!match.result&&<Button className="w-full h-14" disabled={busy||pending} onClick={()=>act('claim')}>Claim referee duty</Button>}
 <div className="grid grid-cols-2 gap-3">{(swapped?[...sides].reverse():sides).map(([side,pair,score])=><section key={side} className="rounded-2xl border bg-card p-3 text-center"><div className="h-24 flex flex-col justify-center font-bold text-base break-words"><span>{pair?.player1?.name}</span><span>{pair?.player2?.name}</span></div><p className="my-4 text-7xl font-black tabular-nums">{score}</p><div className="grid grid-cols-2 gap-2"><Button variant="outline" aria-label={'Subtract point from pair '+side} className="h-16" disabled={busy||pending||!r.actor||!score||!!match.result} onClick={()=>act('minus',side)}><Minus className="h-7 w-7"/></Button><Button aria-label={'Add point to pair '+side} className="h-16" disabled={busy||pending||!r.actor||!!match.result} onClick={()=>act('point',side)}><Plus className="h-7 w-7"/></Button></div></section>)}</div>
 <div role="status" className="text-center min-h-6">{notice||error||(busy||pending?'Saving…':'Score synchronised')}</div><div className="grid grid-cols-2 gap-2"><Button variant="outline" className="h-12" onClick={()=>setSwapped(v=>!v)}><ArrowLeftRight className="mr-2"/>Swap sides</Button><Button variant="outline" className="h-12" disabled={busy||pending||!r.actor||!!match.result} onClick={()=>act('undo')}><Undo2 className="mr-2"/>Undo point</Button></div>
 {match.result?<p className="text-center font-bold">Result confirmed</p>:<Button className="w-full h-14" disabled={busy||pending||!r.actor} onClick={()=>{if(confirm('Submit official result?'))act('confirm')}}>Confirm &amp; Submit Result</Button>}
 <Button variant="outline" className="w-full h-12" onClick={onExit}>Return to Host Control Centre</Button></div></main>
}
