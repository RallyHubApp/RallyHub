/** UAT-only mapping of independently authenticated pilot players. Never accepts caller-supplied DUPR IDs. */
export const PILOT = [
 {slot:'brian',email:'brian.moore007@gmail.com'},
 {slot:'marie',email:'marievcmoore@gmail.com'},
 {slot:'roisin',email:'roisintennis@gmail.com'},
 {slot:'rallyhub',email:'rallyhubapp@gmail.com'}
] as const;
export async function loadPilotPlayerLinks(b:any,user:any) {
 if(String(user?.email||'').toLowerCase()!==PILOT[0].email || !(user?.role==='admin'||user?.kotc_role==='super_admin')) return null;
 const e=b.asServiceRole.entities;
 const users=await e.User.filter({email:{$in:PILOT.map(x=>x.email)}},'id',10);
 if(!Array.isArray(users)||users.length!==4)throw Error('DUPR UAT requires four distinct registered pilot users');
 const ids=PILOT.map(p=>{const found=users.filter((u:any)=>String(u.email||'').toLowerCase()===p.email);if(found.length!==1||!found[0].id)throw Error('DUPR UAT pilot user is ambiguous');return found[0].id;});
 if(new Set(ids).size!==4)throw Error('DUPR UAT pilot users are not distinct');
 const links=await e.DuprPlayerUatLink.filter({owner_user_id:{$in:ids},status:'connected'},'id',10);
 if(!Array.isArray(links)||links.length!==4)throw Error('DUPR UAT requires four independently connected player links');
 const rows=ids.map((id:string,i:number)=>{const found=links.filter((l:any)=>l.owner_user_id===id&&l.status==='connected');if(found.length!==1||!found[0].dupr_id||!found[0].encrypted_token_pair)throw Error('DUPR UAT player link missing or ambiguous: '+PILOT[i].slot);return {slot:PILOT[i].slot,row:found[0]};});
 if(new Set(rows.map((r:any)=>r.row.dupr_id)).size!==4)throw Error('DUPR UAT player identities are not distinct');
 return rows;
}
