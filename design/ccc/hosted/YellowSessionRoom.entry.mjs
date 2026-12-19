// Source for an isolated Base44 acceptance probe. Intentionally outside
// base44/actors; saving this under a managed path would deploy it.
import { Actor, ActorError } from 'base44:runtime/actors';
import { createMemberSessionPrivateRoom } from '../../../base44/shared/memberSessionPrivateRoom.mjs';

// Each deployment is pinned to one synthetic rehearsal scope. This is not a
// tenant selector and is not sourced from browser input. Only the server
// fixture provisioner supplies records and role bindings in the seed.
const scope=Object.freeze({
 mode:'yellow',tenantId:'journey4-synthetic',clubId:'journey4-synthetic',
 rehearsalId:'hosted-member-sessions-v1',season:'2027',
});
const reject=(status,message)=>{throw new ActorError(status,message);};
const allowed=new Set([
 'my_sessions','respond','host_roster','host_invite_member','host_attendance',
 'host_override_booking','host_cancel_booking','session_tasks','session_change_task',
]);
const cap=200_000;
function size(value){
 try{return new TextEncoder().encode(JSON.stringify(value)).length;}catch{return Infinity;}
}
export default class YellowSessionRoom extends Actor {
 static callable=['initialize','booking','bookingFromTrustedServer'];
 #room;
 #privateRoom(){
  return (this.#room??=createMemberSessionPrivateRoom({storage:this.storage,scope}));
 }
 async handleConnect(conn){conn.reject(4003,'Use signed-in booking requests.');}
 // Must be called by app service code, not by an authenticated app admin.
 async initialize(seed,{identity}){
  if(identity?.type!=='service')return reject(403,'Private setup required.');
  if(size(seed)>cap||!seed||seed.merchant!=null||!seed.accounts||!seed.members||
     !Array.isArray(seed.groups)||!Array.isArray(seed.sessions)||seed.sessions.length>12||
     Object.keys(seed.accounts).length>12||Object.keys(seed.members).length>12||
     seed.sessions.some(s=>s.feeMinor!==0 || Object.keys(s.rows??{}).length>12)||
     seed.guestConfig!=null||seed.sportLinks!=null||seed.sportsPlayers!=null||seed.policies!=null)
   return reject(400,'Use a small free-session rehearsal fixture.');
  return await this.#privateRoom().initialize(seed,identity);
 }
 // Only the app server calls this after its platform auth middleware. No
 // identity from the request body may be forwarded as verifiedUserId.
 async bookingFromTrustedServer(args,{identity}){
  if(identity?.type!=='service'||!/^[a-zA-Z0-9_-]{1,160}$/.test(args?.verifiedUserId??''))
   return reject(403,'Verified server request required.');
  return this.booking(args.input,{identity:{type:'authenticated',userId:args.verifiedUserId}});
 }
 async booking(input,{identity}){
  if(identity?.type!=='authenticated')return reject(403,'Sign in for rehearsal.');
  if(!input||!allowed.has(input.action)||size(input)>3500)
   return reject(400,'That action is not available in this rehearsal.');
  return await this.#privateRoom().run(input,identity);
 }
}
