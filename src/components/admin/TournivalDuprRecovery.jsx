import React,{useState} from 'react';
import {Button} from '@/components/ui/button';
import {useAuth} from '@/lib/AuthContext';
import DuprFormatUatPanel from '@/components/profile/DuprFormatUatPanel';
export default function TournivalDuprRecovery(){
 const {user}=useAuth();const [id,I]=useState(''),[event,E]=useState('');
 return <section className="rounded-lg border p-4 space-y-3"><h3 className="font-semibold">Tournival DUPR UAT recovery</h3>
  <label className="block text-sm">Tournival ID <input className="block border rounded p-2 w-full bg-background" value={id} onChange={e=>{I(e.target.value);E('');}}/></label>
  <Button disabled={!id.trim()} onClick={()=>E(id.trim())}>Open authorised review</Button>
  {event&&user?.active_tenant_id&&user?.active_club_id&&<DuprFormatUatPanel key={event} kind="TOURNIVAL" eventId={event} tenantId={user.active_tenant_id} clubId={user.active_club_id}/>}
 </section>;
}
