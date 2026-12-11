import React,{useState,useRef,useEffect} from 'react';
import {Button} from '@/components/ui/button';
import {Minus,Plus} from 'lucide-react';
import {isTournivalTimedMode} from '@/lib/tournivalEngine';
import TournivalMatchClock from './TournivalMatchClock';
import {needsTournivalTieDecision,TournivalTieAtHorn,TournivalTieDecision} from './TournivalTieAtHorn';

const emptyScore={scoreA:0,scoreB:0,revision:0};
const scoreOf=match=>match?.refereeScore||emptyScore;
const revisionOf=match=>Number(scoreOf(match).revision||0);
const newerMatch=(a,b)=>a&&(!b||revisionOf(a)>=revisionOf(b))?a:b;
const project=(match,queued)=>queued.reduce((points,{kind,side})=>{
 if((kind==='point'||kind==='minus')&&(side==='A'||side==='B'))points['score'+side]+=kind==='point'?1:-1;
 return points;
},{...scoreOf(match)});
const isWon=(r,target,margin)=>Math.max(r.scoreA,r.scoreB)>=Number(target)&&Math.abs(r.scoreA-r.scoreB)>=Number(margin);

export default function TournivalRefereeScorer({match,busy,error,onExit,onAction,defaultFormat='first_11_by1'}){
 const initial=/^first_(11|15|21)_by([12])$/.exec(match.matchFormat||defaultFormat)||['','11','1'];
 const [target,setTarget]=useState(initial[1]),[margin,setMargin]=useState(initial[2]);
 const [notice,setNotice]=useState(''),[confirmed,setConfirmed]=useState(null),[queued,setQueued]=useState([]),[ends,setEnds]=useState(false),[leaving,setLeaving]=useState(false);
 const [atHorn,setAtHorn]=useState(false),[serving,setServing]=useState(undefined);
 const sending=useRef(false),queue=useRef([]),base=useRef(match),mounted=useRef(true);
 const latest=useRef(null); latest.current={match,busy,onAction};
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;queue.current=[];}},[]);
 const current=queued.length?(confirmed||match):newerMatch(match,confirmed);
 const r=scoreOf(current);
 const pending=queued[0],local=project(current,queued);
 const format=current.matchFormat||defaultFormat,timed=isTournivalTimedMode(format);
 const f=/^first_(11|15|21)_by([12])$/.exec(format)||initial;
 const threshold=Math.ceil(Number(f[1])/2),won=!timed&&isWon(r,f[1],f[2]),willWin=!timed&&isWon(local,f[1],f[2]);
 const tiedAtHorn=timed&&atHorn&&needsTournivalTieDecision(format,r.scoreA,r.scoreB);
 const confirmReady=timed?atHorn&&(!tiedAtHorn||!!serving):won;
 const pairLabel=pair=>[pair?.player1?.name,pair?.player2?.name].filter(Boolean).join(' & ');
 const ackKey='referee-ends:'+match.id+':'+match.actualMatchStartedAt;
 useEffect(()=>{if(!timed&&r.actor&&Math.max(r.scoreA,r.scoreB)>=threshold&&!sessionStorage.getItem(ackKey))setEnds(true)},[timed,r.scoreA,r.scoreB,threshold,r.actor,ackKey]);
 useEffect(()=>{
  if(!queued.length)return;
  const guard=e=>{e.preventDefault();e.returnValue=''};
  window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard);
 },[queued.length>0]);

 async function drain(){
  if(sending.current)return;
  sending.current=true;
  try{
   while(mounted.current&&queue.current.length){
    const gesture=queue.current[0],previous=base.current,rev=revisionOf(previous);
    let next;
    try{
     next=await latest.current.onAction(gesture.kind,gesture.side,gesture.format,rev);
     if(!next||revisionOf(next)!==rev+1){
      const e=Error('The score changed elsewhere. Review the confirmed score before adding more points.');
      e.authoritativeMatch=next;throw e;
     }
    }catch(e){
     if(!mounted.current)return;
     const unsent=queue.current.length-1;
     const authoritative=newerMatch(e.authoritativeMatch,newerMatch(latest.current.match,previous));
     base.current=authoritative;queue.current=[];setConfirmed(authoritative);setQueued([]);
     const reason=/429|rate.limit/i.test(e.message)?'Connection busy. Check the confirmed score before retrying.':e.message||'Score save could not be verified.';
     setNotice(reason+(unsent?' '+unsent+' queued '+(unsent===1?'tap was':'taps were')+' not sent.':''));
     return;
    }
    if(!mounted.current)return;
    base.current=next;queue.current.shift();setConfirmed(next);setQueued([...queue.current]);
   }
  }finally{sending.current=false;}
 }

 function enqueue(kind,side,format){
  const scoring=kind==='point'||kind==='minus';
  const actions=queue.current;
  if(leaving||(!actions.length&&latest.current.busy)||(!scoring&&actions.length))return;
  if(!actions.length){
   // Anchor all gestures until their own write is reconciled; incoming reads cannot double-apply pending points.
   base.current=newerMatch(latest.current.match,base.current);
   setConfirmed(base.current);
  }
  const score=project(base.current,actions);
  const effective=base.current.matchFormat||defaultFormat, timedMatch=isTournivalTimedMode(effective);
  const rules=/^first_(11|15|21)_by([12])$/.exec(effective)||initial;
  if((scoring&&(!score.actor||base.current.result||score.submittedAt||(timedMatch&&atHorn)))||
     (kind==='point'&&!timedMatch&&isWon(score,rules[1],rules[2]))||(kind==='minus'&&!score['score'+side])||
     (kind==='confirm'&&(base.current.result||(timedMatch?(!atHorn||score.scoreA===score.scoreB&&!['A','B'].includes(side)):!isWon(score,rules[1],rules[2])))))return;
  actions.push({kind,side,format});setNotice('');setQueued([...actions]);
  if(scoring)navigator.vibrate?.(18);
  void drain();
 }

 async function leave(){
  if(queue.current.length||sending.current||leaving||busy)return;
  setLeaving(true);setNotice('');
  try{await onExit();}
  catch(e){setNotice(e?.message||'Cannot load confirmed host results. Try again.');}
  finally{if(mounted.current)setLeaving(false);}
 }

 const busyOther=(busy&&!queued.length)||leaving||pending?.kind==='claim'||pending?.kind==='confirm';
 return <main className="min-h-screen bg-background p-3 text-foreground"><div className="mx-auto max-w-xl space-y-4">
  <header className="text-center"><h1 className="text-xl font-bold">{match.stage==='Final'?'Final — Gold / Silver':'Bronze playoff'}</h1><p>Court {match.court}</p></header>
  {!r.actor&&!current.result?<section className="space-y-4 rounded-xl border p-4"><h2 className="font-bold">Referee match setup</h2>{timed?<p>{format.slice(6)}-minute timed match. Stop scoring at the horn.</p>:<><p>Play to</p><div className="grid grid-cols-3 gap-2">{['11','15','21'].map(n=><Button key={n} variant={target===n?'default':'outline'} disabled={busyOther} onClick={()=>setTarget(n)}>{n}</Button>)}</div>
   <p>Winning margin</p><div className="grid grid-cols-2 gap-2">{['1','2'].map(n=><Button key={n} variant={margin===n?'default':'outline'} disabled={busyOther} onClick={()=>setMargin(n)}>Win by {n}</Button>)}</div>
   <p>Change ends at {Math.ceil(Number(target)/2)}</p></>}<Button className="h-14 w-full" disabled={busyOther||queued.length>0} onClick={()=>enqueue('claim',undefined,timed?format:'first_'+target+'_by'+margin)}>Start Refereeing</Button></section>:
  <>
   <p className="text-center">{timed?format.slice(6)+'-minute timed match':<>First to {f[1]}, win by {f[2]}</>}</p>
   {timed&&<div className="text-center"><TournivalMatchClock startedAt={current.actualMatchStartedAt} finishedAt={current.finishedAt}/></div>}
   <div className="grid grid-cols-2 gap-3">{[['A',match.pair1,local.scoreA],['B',match.pair2,local.scoreB]].map(([side,pair,score])=>
    <section key={side} aria-label={'Pair '+side} className={'rounded-2xl border p-3 text-center '+(current.result?.winner===side?'border-green-500 bg-green-100 text-green-900':current.result?'bg-slate-100 text-slate-900':'bg-card')}>
     <div className="flex h-24 flex-col justify-center break-words text-base font-bold"><span>{pair?.player1?.name}</span><span>{pair?.player2?.name}</span></div>
     {current.result?.winner===side&&<p className="font-bold">🏆 WINNERS</p>}
     <p data-testid={'referee-score-'+side} className={'my-4 text-7xl font-black tabular-nums '+(score!==r['score'+side]?'text-amber-700 dark:text-amber-300':'')}>{score}</p>
     <div className="grid grid-cols-2 gap-2">
      <Button variant="outline" aria-label={'Subtract point from pair '+side} className="h-16 touch-manipulation" disabled={!score||!!current.result||busyOther||(timed&&atHorn)} onClick={()=>enqueue('minus',side)}><Minus className="h-7 w-7"/></Button>
      <Button aria-label={'Add point to pair '+side} className="h-16 touch-manipulation" disabled={willWin||!!current.result||busyOther||(timed&&atHorn)} onClick={()=>enqueue('point',side)}><Plus className="h-7 w-7"/></Button>
     </div>
    </section>)}</div>
   {!timed&&ends&&!current.result&&<section className="rounded-xl bg-amber-100 p-4 text-center text-amber-950"><strong>CHANGE ENDS NOW</strong><Button className="mt-2 w-full" onClick={()=>{sessionStorage.setItem(ackKey,'1');setEnds(false)}}>Acknowledge</Button></section>}
   {current.result?<><p className="text-center font-bold">Result confirmed</p><TournivalTieDecision result={current.result}/></>:<>
    {timed?(
      atHorn?<><p className="text-center font-bold">Score at the horn: {r.scoreA}–{r.scoreB}</p>
       {tiedAtHorn&&<TournivalTieAtHorn selected={serving} onSelect={setServing} disabled={busyOther} names={{A:pairLabel(match.pair1),B:pairLabel(match.pair2)}}/>}
       <Button variant="outline" className="w-full" disabled={busyOther||queued.length>0} onClick={()=>{setAtHorn(false);setServing(undefined)}}>Return to scoring</Button></>:
       <Button className="h-14 w-full" disabled={busyOther||queued.length>0} onClick={()=>setAtHorn(true)}>Horn sounded — stop scoring</Button>
    ):<p className="text-center font-bold">{won?'Match complete':Math.max(r.scoreA,r.scoreB)>=Number(f[1])-1&&Number(f[2])===2?'Two-point winning margin required':''}</p>}
    {(!timed||atHorn)&&<Button className="h-14 w-full" disabled={!confirmReady||busyOther||queued.length>0} onClick={()=>{if(!queue.current.length&&confirm('Submit official result?'))enqueue('confirm',tiedAtHorn?serving:undefined)}}>Confirm &amp; Submit Result</Button>}
   </>}
  </>}
  <div role="status" className="min-h-12 text-center">{notice||error||(leaving?'Loading confirmed host scores…':queued.length?('Saving '+(queued.length===1?'1 change':queued.length+' changes')+'… Confirmed '+r.scoreA+'–'+r.scoreB):busy?'Saving…':'Score synchronised')}</div>
  <Button variant="outline" className="h-12 w-full" disabled={busy||queued.length>0||leaving} onClick={leave}>Return to Host Control Centre</Button>
 </div></main>;
}
