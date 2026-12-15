import {sameCommsScope,type Scope,type Source} from './communicationsContract.ts';

type PlatformRoute={scope:{kind:'platform'};senderClass:'rallyhub_platform';credentialMode:'platform_shared_gmail'};
type TenantRoute={scope:Extract<Scope,{kind:'tenant'}>;senderClass:'tenant_dedicated';credentialMode:'tenant_gateway'|'tenant_byo_gmail'};
type SenderRoute=(PlatformRoute|TenantRoute)&{
 id:string;version:string;state:'configured'|'disabled';purpose:string;channel:'email';
 accountId:string;senderEmail:string;
};
export type SenderIdentityProof={
 scope:Scope;status:'verified';routeId:string;routeVersion:string;credentialMode:SenderRoute['credentialMode'];
 actualAccountId:string;actualSenderEmail:string;
};
export type VerifiedCentreSender=SenderRoute&{state:'configured'};
// The existing Directory sender purpose is 'directory', independent of
// the approved template-purpose key. This mapping is Centre-owned.
export const centreSenderPurpose=(source:Source)=>source.module==='directory'?'directory':
 (source.module==='member'&&source.purpose==='membership_paid_welcome')||
 (source.module==='booking'&&source.purpose==='guest_session_followup')?'club_comms':source.purpose;
const identifier=(val:unknown)=>typeof val==='string'&&/^[a-zA-Z0-9._:@-]{1,240}$/.test(val);
const email=(value:unknown)=>typeof value==='string'&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
const normalized=(value:string)=>value.toLowerCase();
/**
 * Run after a trusted repository resolved the route in the exact requested
 * scope and verified the effective account through the approved connector or
 * gateway. Never convert raw module/HTTP data into SenderIdentityProof.
 */
export function verifyCentreSender(input:{scope:Scope;purpose:string;expectedRouteId:string;expectedVersion:string;expectedAccountId:string;route:unknown;identity:unknown}):VerifiedCentreSender|null{
 const r=input.route as SenderRoute;
 const p=input.identity as SenderIdentityProof;
 if(!r||!p||!sameCommsScope(input.scope,r.scope)||!sameCommsScope(input.scope,p.scope)||
    r.state!=='configured'||r.channel!=='email'||p.status!=='verified'||
    r.purpose!==input.purpose||r.id!==input.expectedRouteId||r.version!==input.expectedVersion||r.accountId!==input.expectedAccountId||
    !identifier(r.id)||!identifier(r.version)||!identifier(r.accountId)||
    r.id!==p.routeId||r.version!==p.routeVersion||r.credentialMode!==p.credentialMode||
    r.accountId!==p.actualAccountId||!email(r.senderEmail)||!email(p.actualSenderEmail)||
    normalized(r.senderEmail)!==normalized(p.actualSenderEmail))return null;
 if(input.scope.kind==='platform'){
  if(['tenantId','clubId','tenant_id','club_id'].some(k=>Object.hasOwn(r,k)||Object.hasOwn(p,k)))return null;
  if(r.senderClass!=='rallyhub_platform'||r.credentialMode!=='platform_shared_gmail')return null;
 }else if(r.senderClass!=='tenant_dedicated'||!['tenant_gateway','tenant_byo_gmail'].includes(r.credentialMode))return null;
 const approved={id:r.id,version:r.version,state:'configured' as const,purpose:r.purpose,channel:'email' as const,
  accountId:r.accountId,senderEmail:r.senderEmail};
 if(input.scope.kind==='platform')return {...approved,scope:{kind:'platform'},senderClass:'rallyhub_platform',credentialMode:'platform_shared_gmail'};
 return {...approved,scope:input.scope,senderClass:'tenant_dedicated',credentialMode:r.credentialMode as TenantRoute['credentialMode']};
}
