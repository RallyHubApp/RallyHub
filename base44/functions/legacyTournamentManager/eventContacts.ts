export async function eventContacts(e:any,event:any){
 const scope={tenant_id:event.tenant_id};
 const rows=await e.TournivalRegistration.filter({...scope,tournament_id:event.id},'-registered_at',500);
 if(rows.length>=500)throw Error('Contact list requires pagination');
 const active=rows.filter((r:any)=>!r.rehearsal&&!r.withdrawn_at&&['confirmed','pending_payment'].includes(r.registration_status));
 return Promise.all(active.map(async(r:any)=>{
 const player=r.player_id?(await e.Player.filter({...scope,id:r.player_id}))?.[0]:null;
 const personId=r.person_id||player?.person_id;
 const person=personId?(await e.Person.filter({...scope,id:personId}))?.[0]:null;
 return {id:r.id,name:r.full_name,phone:r.mobile||player?.phone||'',emergencyName:person?.emergency_contact_name||'',emergencyRelationship:person?.emergency_contact_relationship||'',emergencyPhone:person?.emergency_mobile||'',checkedIn:!!r.checked_in_at};
 }));
}
