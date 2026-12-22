import {Actor,ActorError} from 'base44:runtime/actors';
import {createMemberSessionPrivateRoom,PAID_REHEARSAL_SCOPE,PAID_REHEARSAL_ACCOUNT} from '../../../base44/shared/memberSessionPrivateRoom.mjs';
const reject=(status,message)=>{throw new ActorError(status,message)};
const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
const size=v=>{try{return new TextEncoder().encode(JSON.stringify(v)).length}catch{return Infinity}};
const allowed=new Set(['my_sessions','respond','host_roster','host_invite_member','host_attendance','host_override_booking','host_cancel_booking','request_refund_review','session_tasks','session_change_task','session_comments','session_post_comment']);
export default class YellowPaidSessionRoom extends Actor {
 static callable=['initialize','bookingFromTrustedServer','checkoutContext','claimCheckout','recordCheckout','paymentContext','settleProviderProof'];
 #room;
 #privateRoom(){return(this.#room??=createMemberSessionPrivateRoom({storage:this.storage,scope:PAID_REHEARSAL_SCOPE,paidRehearsal:true}));}
 async handleConnect(conn){conn.reject(4003,'Use signed-in booking requests.');}
 async initialize(seed,{identity}){
  if(identity?.type!=='service')return reject(403,'Private setup required.');
  if(size(seed)>200000||!seed||!seed.accounts||!seed.members||!Array.isArray(seed.groups)||!Array.isArray(seed.sessions)||
     seed.sessions.length<1||seed.sessions.length>12||Object.keys(seed.accounts).length>12||Object.keys(seed.members).length>12||
     seed.sessions.some(s=>s.feeMinor!==550||s.currency!=='EUR'||Object.keys(s.rows??{}).length>12)||
     seed.guestConfig!=null||seed.sportLinks!=null||seed.sportsPlayers!=null||seed.policies!=null||
     Object.keys(PAID_REHEARSAL_ACCOUNT).some(k=>seed.merchant?.[k]!==PAID_REHEARSAL_ACCOUNT[k]))return reject(400,'Use the isolated sandbox fixture.');
  return await this.#privateRoom().initialize(seed,identity);
 }
 #verified(args,identity){if(identity?.type!=='service'||!token(args?.verifiedUserId)||size(args)>12000)return reject(403,'Verified server request required.');}
 async bookingFromTrustedServer(args,{identity}){
  this.#verified(args,identity);
  if(!allowed.has(args.input?.action)||size(args.input)>3500)return reject(400,'That action is not available in this rehearsal.');
  return await this.#privateRoom().run(args.input,{type:'authenticated',userId:args.verifiedUserId});
 }
 async checkoutContext(args,{identity}){this.#verified(args,identity);return this.#privateRoom().checkoutContext(args,identity);}
 async claimCheckout(args,{identity}){this.#verified(args,identity);return this.#privateRoom().claimCheckout(args,identity);}
 async recordCheckout(args,{identity}){this.#verified(args,identity);return this.#privateRoom().recordCheckout(args,identity);}
 async paymentContext(args,{identity}){this.#verified(args,identity);return this.#privateRoom().paymentContext(args,identity);}
 async settleProviderProof(args,{identity}){this.#verified(args,identity);return this.#privateRoom().settleProviderProof(args,identity);}
}
