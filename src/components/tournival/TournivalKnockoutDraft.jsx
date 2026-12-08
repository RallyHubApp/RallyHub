import React from 'react';
import {Button} from '@/components/ui/button';
import {buildKnockoutState,knockoutDraftErrors,knockoutPresets,safeKnockoutFallback,suggestKnockout,swapKnockoutPlayers,validKnockoutWeights} from '@/lib/tournivalKnockoutDraft';

export default function TournivalKnockoutDraft({review,seeds,rounds,results,onCancel,onConfirm}){
  const [preset,setPreset]=React.useState('balanced');
  const [custom,setCustom]=React.useState([50,35,15]);
  const [pairs,setPairs]=React.useState(null);
  const [original,setOriginal]=React.useState(null);
  const [selected,setSelected]=React.useState(null);
  const [history,setHistory]=React.useState([]);
  const [busy,setBusy]=React.useState(false);
  const [message,setMessage]=React.useState('');
  const weights=preset==='custom'?custom:knockoutPresets[preset].weights;
  const qualifiers=review.ranked.slice(0,16);
  const errors=pairs?knockoutDraftErrors(pairs,qualifiers,seeds):[];
  const usePairs=next=>{setPairs(next);setOriginal(next);setHistory([]);setSelected(null);};
  const generate=kind=>{
    setMessage('');
    try{
      if(kind==='fallback'){usePairs(safeKnockoutFallback(qualifiers,seeds));return;}
      usePairs(suggestKnockout(qualifiers,seeds,rounds,results,weights));
    }catch(e){setMessage(e.message||'Unable to create the suggested draw. Try the fallback.');}
  };
  const pick=item=>{
    if(!selected||selected.pair===item.pair){setSelected(selected?.pair===item.pair&&selected.role===item.role?null:item);return;}
    setHistory(h=>[...h,pairs]);setPairs(swapKnockoutPlayers(pairs,selected,item));setSelected(null);setMessage('');
  };
  const commit=async()=>{
    if(!pairs||errors.length||busy)return;
    setBusy(true);setMessage('');
    try{await onConfirm(pairs);}catch(e){setMessage(e.message||'Could not save the draw. Your draft is still here.');}
    finally{setBusy(false);}
  };
  return <section className="glass rounded-xl p-4 space-y-3" aria-label="Knockout draw preview">
    <h3 className="font-bold">Preview and lock quarter-finals</h3>
    <p className="text-sm">The top 16 are fixed. Choose how to pair them. A preview does not start matches or change player links.</p>
    <label className="block text-sm">Knockout weighting<select className="block w-full min-h-11 rounded border bg-background" disabled={busy} value={preset} onChange={e=>{setPreset(e.target.value);setPairs(null);setSelected(null);setMessage('');}}>
      {Object.entries(knockoutPresets).map(([k,p])=><option key={k} value={k}>{p.label} ({p.weights.join('/')})</option>)}<option value="custom">Custom weights</option>
    </select></label>
    {preset==='custom'&&<div className="grid gap-2 sm:grid-cols-3">{['Original seeding','Qualification performance','Difficulty-adjusted performance'].map((name,i)=><label className="text-sm" key={name}>{name} (%)<input className="block w-full min-h-11 rounded border bg-background px-2" type="number" min="0" max="100" step="1" value={custom[i]} disabled={busy} onChange={e=>{setCustom(old=>old.map((n,j)=>i===j?(e.target.value===''?'':Number(e.target.value)):n));setPairs(null);setSelected(null);}}/></label>)}</div>}
    {!validKnockoutWeights(weights)&&<p role="status">Use whole percentages totalling 100.</p>}
    <div className="flex flex-wrap gap-2"><Button disabled={busy||!validKnockoutWeights(weights)} onClick={()=>generate('suggest')}>Generate recommended preview</Button><Button disabled={busy} variant="outline" onClick={()=>generate('fallback')}>Use fallback draw</Button></div>
    {pairs&&<>
      <p className="text-sm">Tap two players in different pairs to swap them. The bracket stays fixed when you lock it.</p>
      <div className="grid gap-3 sm:grid-cols-2">{buildKnockoutState(pairs).bracket.map((m,i)=><div key={m.id} className="rounded border p-3 space-y-2"><h4 className="font-semibold">Quarter-final {i+1}</h4>
        {[m.pair1,m.pair2].map(p=><div key={p.seed} className="grid gap-1"><span className="text-xs">Pair {p.seed}</span>{['player1','player2'].map(role=><Button key={role} aria-label={'Pair '+p.seed+': '+p[role].name} aria-pressed={selected?.pair===p.seed-1&&selected?.role===role} variant={selected?.pair===p.seed-1&&selected?.role===role?'default':'outline'} disabled={busy} className="min-h-11 h-auto text-wrap justify-start" onClick={()=>pick({pair:p.seed-1,role})}>{p[role].name}</Button>)}</div>)}
      </div>)}</div>
      <p role="status" className={errors.length?'text-amber-700':'text-green-700'}>{errors.length?errors.join(' '):'Valid draw: all 16 qualifiers assigned once.'}</p>
      <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy||!history.length} onClick={()=>{setPairs(history.at(-1));setHistory(h=>h.slice(0,-1));setSelected(null);}}>Undo swap</Button><Button variant="outline" disabled={busy} onClick={()=>{setHistory(h=>[...h,pairs]);setPairs(original);setSelected(null);}}>Restore preview</Button><Button disabled={busy||errors.length>0} onClick={commit}>{busy?'Saving…':'Confirm and lock knockout draw'}</Button></div>
    </>}
    {message&&<p role="alert">{message}</p>}
    <Button variant="ghost" disabled={busy} onClick={onCancel}>Back to standings without saving</Button>
  </section>;
}
