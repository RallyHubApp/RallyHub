import {canRequestSessionRefund} from '../../src/lib/ccc/memberSessionCancellationPolicy.mjs';

/** Stage a manual request for the existing refund service. Caller-supplied
 * payment IDs, values, roles and times cannot grant a refund. Does not send
 * money; the existing finance service still owns claim and provider checks. */
export function prepareManualSessionRefund({session,personId,grant,verifiedPayment}){
 if(!grant?.authenticated||grant.active!==true||grant.canRefundSession!==true||
    grant.tenantId!==session?.tenantId||grant.clubId!==session?.clubId||grant.sessionId!==session?.id)
  return {eligible:false,reason:'refund_permission_required'};
 const row=Object.hasOwn(session?.rows??{},personId)?session.rows[personId]:null;
 if(!canRequestSessionRefund(row,session.startsAt))return {eligible:false,reason:'not_refundable'};
 const p=verifiedPayment;
 if(p?.tenantId!==session.tenantId||p?.clubId!==session.clubId||p?.sessionId!==session.id||
    p?.personId!==personId||p?.provider!=='sumup'||p?.verified!==true||p?.status!=='paid'||
    p?.reference!==row.paymentReference||typeof p?.id!=='string'||!p.id||
    !Number.isSafeInteger(p.amountMinor)||p.amountMinor!==session.feeMinor||p.currency!==session.currency)
  return {eligible:false,reason:'original_payment_requires_verification'};
 return {eligible:true,request:{
  idempotencyKey:JSON.stringify(['session-refund',session.tenantId,session.clubId,session.id,p.id]),
  tenantId:session.tenantId,clubId:session.clubId,sessionId:session.id,paymentRecordId:p.id,
  amountMinor:p.amountMinor,currency:p.currency,mode:'manual_review',
 }};
}
