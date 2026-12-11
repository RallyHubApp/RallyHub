import React,{useState,useEffect,useRef} from 'react';
import {base44} from '@/api/base44Client';
import RichMessageEditor from './RichMessageEditor.jsx';
import {PersonalisationFields,MessageButtonEditor,BrandedMessagePreview} from './BrandedMessageTools.jsx';

const fields=[['FIRST_NAME','First name'],['EVENT_NAME','Event name'],['EVENT_DATE','Event date'],['START_TIME','Start time'],['VENUE','Venue']];
const destinations=[
 {kind:'my_tournival',name:'Shared My Tournival link',label:'Open My Tournival'},
 {kind:'results',name:'Tournival results',label:'See the results'},
 {kind:'custom',name:'Another HTTPS link',label:''}
];
const input='block w-full rounded border p-2';
export default function TournivalUpdateComposer({eventId,user,onQueued,invoke,rehearsal=false}){
 const [players,P]=useState([]),[selected,S]=useState([]),[subject,U]=useState('Tournival player update'),
  [heading,H]=useState('Player update'),[html,D]=useState(''),[plain,Q]=useState(''),[wa,W]=useState(''),
  [channel,C]=useState('email'),[actionButton,A]=useState({kind:'none',label:'',url:''}),
  [insertion,I]=useState(null),[colours,K]=useState({}),[previewResult,V]=useState(null),
  [busy,B]=useState(false),[previewBusy,F]=useState(false),[error,E]=useState(''),
  [operation,O]=useState(()=>crypto.randomUUID());
 const seq=useRef(0);
 const call=async(action,extra={})=>{
  const args={action,ownerScope:'tenant',purpose:'tournival_player_update',tenantId:user.active_tenant_id,clubId:user.active_club_id,eventId,...extra};
  const r=invoke?await invoke(args):await base44.functions.invoke('communicationsEngine',args);
  if(!r.data?.success)throw Error(r.data?.error||'Request failed');
  return r.data;
 };
 const run=async(fn)=>{B(true);E('');try{await fn()}catch(e){E(e?.response?.data?.error||e.message)}finally{B(false)}};
 const eligible=[...new Map(players.map(p=>[p.id,p])).values()].filter(p=>channel==='email'?p.email:p.mobile).sort((a,b)=>a.name.localeCompare(b.name));
 const message=channel==='email'?plain:wa;
 const payload={subject,heading,message,channel,html,...(channel==='email'?{actionButton}:{})};
 const signature=JSON.stringify(payload),preview=previewResult?.signature===signature?previewResult.data:null;
 useEffect(()=>{run(async()=>P((await call('tournival_update_roster')).players))},[eventId]);
 const refreshPreview=async()=>{
  const n=++seq.current;
  F(true);E('');V(null);
  try{
   const data=await call('tournival_update_preview',payload);
   if(n===seq.current){V({signature,data});K(data.colours||{});}
  }catch(e){if(n===seq.current)E(e?.response?.data?.error||e.message);}
  finally{if(n===seq.current)F(false);}
 };
 const queue=()=>{
  if(!preview||!window.confirm('Queue update for '+selected.length+' selected players?'))return;
  run(async()=>{await call('tournival_update_queue',{...payload,playerIds:selected,operationId:operation,confirmQueue:true});O(crypto.randomUUID());await onQueued()});
 };
 return <section className="space-y-3 rounded-xl border p-4">
  <h4 className="font-bold">Branded player communications</h4>
  <label>Channel <select value={channel} onChange={e=>{C(e.target.value);S([])}}>
   <option value="email">Email</option><option value="whatsapp">WhatsApp</option>
  </select></label>
  <div><button type="button" onClick={()=>S(eligible.map(p=>p.id))}>Select all</button>{' · '}
   <button type="button" onClick={()=>S([])}>Deselect all</button>{' · '}
   {selected.length} selected · {players.filter(p=>p.status==='confirmed').length} confirmed · {players.filter(p=>p.status==='waitlisted').length} waiting list</div>
  <div className="max-h-40 overflow-auto">{eligible.map(p=><label key={p.id} className="block">
   <input type="checkbox" checked={selected.includes(p.id)} onChange={e=>S(old=>e.target.checked?[...old,p.id]:old.filter(x=>x!==p.id))}/>
   {' '}{p.name}{p.status==='waitlisted'?' · Waiting list':''}</label>)}</div>
  <div className="grid min-w-0 gap-4 lg:grid-cols-2">
   <div className="min-w-0 space-y-3">
    <label>Subject<input className={input} value={subject} onChange={e=>U(e.target.value)}/></label>
    {channel==='email'?<>
     <label>Message heading<input className={input} value={heading} onChange={e=>H(e.target.value)}/></label>
     <PersonalisationFields fields={fields} onInsert={key=>I('{{'+key+'}}')}/>
     <RichMessageEditor value={plain} htmlValue={html} setValue={Q} setHtmlValue={D}
      brand={colours} insertHtml={insertion} onInserted={()=>I(null)}/>
     <MessageButtonEditor value={actionButton} onChange={A} destinations={destinations}/>
    </>:<textarea className={input+' min-h-28'} placeholder="WhatsApp message" value={wa} onChange={e=>W(e.target.value)}/>}
   </div>
   <BrandedMessagePreview preview={preview} busy={previewBusy} channel={channel} onPreview={refreshPreview}/>
  </div>
  <button type="button" className="rounded border p-2" disabled={busy||!preview||!selected.length||!message.trim()||!subject.trim()} onClick={queue}>
   {rehearsal?'Simulate queue for selected players':'Queue selected messages'}
  </button>
  {error&&<p role="alert">{error}</p>}
 </section>;
}

