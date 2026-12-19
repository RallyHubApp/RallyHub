export const REFUND_CUTOFF_MS=24*60*60*1000;

export function paidCancellationDisposition(startsAt,cancelledAt){
 if(!Number.isSafeInteger(startsAt)||!Number.isSafeInteger(cancelledAt))return 'blocked_unverified_time';
 return startsAt-cancelledAt>=REFUND_CUTOFF_MS?'host_review':'not_refundable_within_24h';
}

/** The refund screen must still verify the original payment independently and
 * use existing tenant finance permissions. This decision never calls SumUp. */
export function canRequestSessionRefund(row,startsAt){
 return row?.status==='cancelled'&&typeof row.paymentReference==='string'&&row.paymentReference.length>0&&
  row.refundDisposition==='host_review'&&paidCancellationDisposition(startsAt,row.cancelledAt)==='host_review';
}
