import React,{useState} from 'react';
import {base44} from '@/api/base44Client';
const types={SafetyVenueProfile:['Venue safety profile',{venue_id:'',eircode:'',aed_location:'',ambulance_access:'',kit_location:''}],SafetyFirstAider:['First aider',{person_id:'',qualification:'',expires_at:'',status:'active'}],SafetyKitItem:['Kit item',{kit_id:'',item_name:'',quantity:0,minimum_quantity:0,expiry:''}],SafetyFollowUp:['Follow-up',{incident_id:'',assigned_to:'',due_at:'',status:'open',kind:'welfare',notes:''}],SafetyGuidance:['Guidance draft',{topic:'',content:'',source_url:''}]};
export default function SafetyManagementPreview(){
 const [type,setType]=useState('SafetyVenueProfile'),[record,setRecord]=useState({...types.SafetyVenueProfile[1]}),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 return <form className="mt-4 space-y-3 rounded border p-3" onSubmit={async e=>{e.preventDefault();setBusy(true);setMessage('');try{const r=await base44.functions.invoke('clubSafety',{action:'admin_validate',entity:type,record});setMessage(r.data?.success?'Validation passed. No record saved.':'Validation unsuccessful. No record saved.')}catch{setMessage('Validation unavailable or rejected. No record saved.')}finally{setBusy(false)}}}>
 <h3 className="font-semibold">Management form preview</h3><p className="text-sm">Fictional information only. Saving is disabled.</p>
 <label className="block">Record type<select className="block border rounded p-2" value={type} onChange={e=>{setType(e.target.value);setRecord({...types[e.target.value][1]});setMessage('')}}>{Object.entries(types).map(([k,v])=><option key={k} value={k}>{v[0]}</option>)}</select></label>
 {Object.entries(record).map(([k,v])=><label key={k} className="block text-sm">{k.replaceAll('_',' ')}<input className="block w-full border rounded p-2 bg-background" type={typeof v==='number'?'number':'text'} value={v} onChange={e=>setRecord(r=>({...r,[k]:typeof v==='number'?Number(e.target.value):e.target.value}))}/></label>)}
 <button className="rounded border p-2" disabled={busy} type="submit">Validate draft</button><p role="status">{message}</p></form>
}
