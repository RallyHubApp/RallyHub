import {isStrictCommsScope,sameCommsScope,type Scope,type Snapshot} from './communicationsContract.ts';
import {centreSenderPurpose,verifyCentreSender,type VerifiedCentreSender} from './centreSenderPolicy.ts';

type AuthorizedAttempt={id:string;scope:Scope;status:'approved';snapshot:Snapshot;senderRouteId:string;senderRouteVersion:string;senderAccountId:string};
type Receipt={state:'accepted';correlationId:string;providerReceiptId:string}|{state:'unverified'};
type DispatchDeps={
 loadApprovedAttempt:(id:string,scope:Scope)=>Promise<AuthorizedAttempt|null>;
 verifyCurrentApprovalAndEligibility:(attempt:AuthorizedAttempt)=>Promise<boolean>;
 // Resolve exact purpose/scope, and verify identity server-side. No fallback.
 resolveVerifiedSender:(attempt:AuthorizedAttempt)=>Promise<{route:unknown;identity:unknown}>;
 // Includes expected scope/approval/message revisions; returns false if stale.
 claimApprovedAttempt:(attempt:AuthorizedAttempt)=>Promise<boolean>;
 sendWithExactCentreTransport:(attempt:AuthorizedAttempt,sender:VerifiedCentreSender)=>Promise<Receipt>;
 recordConfirmedAcceptance:(attempt:AuthorizedAttempt,receipt:Extract<Receipt,{state:'accepted'}>)=>Promise<boolean>;
};
/**
 * The scheduler invokes this Centre-only adapter by ledger ID. Source modules
 * must neither import this nor implement any DispatchDeps. Failed/ambiguous
 * claims may not be reset by this boundary. WhatsApp is never sent here.
 */
export async function dispatchCentreAttempt(deps:DispatchDeps,request:{attemptId:string;scope:Scope}){
 if(Object.keys(request).some(k=>k!=='attemptId'&&k!=='scope')||!isStrictCommsScope(request.scope)||!/^[a-zA-Z0-9._:-]{1,160}$/.test(request.attemptId))
  throw Error('Dispatch only accepts an approved attempt and its scope');
 const a=await deps.loadApprovedAttempt(request.attemptId,request.scope);
 if(!a||a.id!==request.attemptId||a.status!=='approved'||a.snapshot.channel!=='email'||!a.senderRouteId||!a.senderRouteVersion||!a.senderAccountId||
  !sameCommsScope(a.scope,request.scope)||!sameCommsScope(a.snapshot.scope,a.scope)||
  !await deps.verifyCurrentApprovalAndEligibility(a))return 'held';
 let resolution;
 try{resolution=await deps.resolveVerifiedSender(a);}catch{return 'held';}
 const sender=verifyCentreSender({scope:a.scope,purpose:centreSenderPurpose(a.snapshot.source),expectedRouteId:a.senderRouteId,expectedVersion:a.senderRouteVersion,
  expectedAccountId:a.senderAccountId,route:resolution?.route,identity:resolution?.identity});
 if(!sender)return 'held';
 if(!await deps.claimApprovedAttempt(a))return 'already_claimed';
 let receipt:Receipt;
 try{receipt=await deps.sendWithExactCentreTransport(a,sender);}catch{return 'provider_unverified';}
 if(receipt.state!=='accepted'||receipt.correlationId!==a.id||!receipt.providerReceiptId)return 'provider_unverified';
 try{return await deps.recordConfirmedAcceptance(a,receipt)?'accepted':'provider_accepted_ledger_unverified';}
 catch{return 'provider_accepted_ledger_unverified';}
}
