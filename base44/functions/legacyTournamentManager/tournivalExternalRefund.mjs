const finalStatus=new Set(['REFUNDED','SUCCESSFUL']);
const amountMatches=(amount,expected)=>amount!==null&&amount!==''&&Number.isFinite(Number(amount))&&Math.abs(Number(amount))===Number(expected);
export function inspectFullSumUpRefund(tx,payment,merchantCode){
  const block=reason=>({event:null,reason});
  if(!tx||typeof tx!=='object')return block('transaction_response_unavailable');
  if(tx.id!==payment.provider_transaction_id)return block('transaction_id_mismatch');
  if(tx.merchant_code!==merchantCode)return block('merchant_mismatch');
  if(tx.currency!==payment.currency)return block('currency_mismatch');
  if(Number(tx.amount)!==Number(payment.amount))return block('original_amount_mismatch');
  // The original sale and its nested refund event have separate statuses.
  // SUCCESSFUL alone is not refund proof; the specific final refund event
  // and a second receipt request must still match the full payment.
  if(!['REFUNDED','SUCCESSFUL'].includes(tx.status))return block('original_status_not_refunded');
  if(!Array.isArray(tx.events))return block(Array.isArray(tx.transaction_events)?
    'only_detailed_transaction_events_present':'transaction_events_unavailable');
  if(tx.events.some(e=>!e?.type))return block('compact_event_type_unavailable');
  if(tx.events.some(e=>e.type==='CHARGE_BACK'))return block('chargeback_event_present');
  const refunds=tx.events.filter(e=>e.type==='REFUND'&&e.status!=='FAILED');
  if(refunds.length!==1)return block(refunds.length===0?
    (Array.isArray(tx.transaction_events)&&tx.transaction_events.some(e=>e?.event_type==='REFUND')?'refund_in_detailed_events_only':'no_active_compact_refund_event'):
    'multiple_active_refund_events');
  const event=refunds[0];
  if(!finalStatus.has(event.status))return block('refund_event_not_final');
  if(event.transaction_id!==tx.id)return block(event.transaction_id?'refund_event_transaction_id_mismatch':'refund_event_transaction_id_unavailable');
  if(!Number.isSafeInteger(event.id)||event.id<=0)return block(typeof event.id==='string'?'refund_event_id_string':'refund_event_id_unavailable');
  if(!amountMatches(event.amount,payment.amount))return block(event.amount==null?'refund_event_amount_unavailable':'refund_event_amount_mismatch');
  return {event,reason:null};
}
export function matchingFullSumUpRefund(tx,payment,merchantCode){
  return inspectFullSumUpRefund(tx,payment,merchantCode).event;
}
export function confirmSumUpRefundReceipt(receipt,event,payment,merchantCode){
  const tx=receipt?.transaction_data;
  if(tx?.transaction_id!==payment.provider_transaction_id||tx.merchant_code!==merchantCode||tx.currency!==payment.currency||
     Number(tx.amount)!==Number(payment.amount)||!Array.isArray(tx.events))return null;
  const matches=tx.events.filter(e=>e?.id===event.id);
  if(matches.length!==1)return null;
  const match=matches[0];
  const receiptNumber=typeof match.receipt_no==='string'?match.receipt_no.trim():'';
  const date=Date.parse(match.timestamp);
  return match.transaction_id===tx.transaction_id&&match.type==='REFUND'&&finalStatus.has(match.status)&&
    amountMatches(match.amount,payment.amount)&&receiptNumber&&receiptNumber.length<=120&&Number.isFinite(date)?
    {receiptNumber,providerRefundEventId:String(match.id),completedAt:new Date(date).toISOString()}:null;
}

export async function settleExternalTournivalRefund(e,{scope,tournamentId,reg,payment,proof,userId,now=new Date()}){
  const lock=payment.external_refund_reconcile_lock_until??null;
  if(lock&&(!Number.isFinite(Date.parse(lock))||Date.parse(lock)>now.getTime()))
    throw Error('Refund reconciliation is already running. Review the same SumUp receipt once it finishes.');
  const until=new Date(now.getTime()+15*60*1000).toISOString();
  const key={...scope,id:payment.id};
  const claim=await e.PaymentRecord.updateMany({...key,payment_status:payment.payment_status,
    external_refund_reconcile_lock_until:lock},{$set:{external_refund_reconcile_lock_until:until}});
  if(claim.updated!==1)throw Error('Payment changed. Review the same SumUp receipt again.');
  try{
    const prior=(await e.PaymentRefund.filter({...scope,payment_record_id:payment.id},'-requested_at',30))||[];
    const same=prior.filter(r=>r.status==='succeeded'&&r.source_system==='rallyhub_sumup_external'&&
      r.provider_refund_id===proof.providerRefundEventId&&r.provider_transaction_id===payment.provider_transaction_id&&
      r.provider_account_id===payment.provider_account_id&&r.purpose_id===reg.id&&
      r.currency===payment.currency&&Number(r.amount)===Number(payment.amount)&&r.notes==='SumUp refund receipt '+proof.receiptNumber);
    if(same.length>1||prior.some(r=>!same.includes(r)&&r.status!=='failed')||
      (payment.payment_status==='refunded'&&!same.length))throw Error('Another refund record requires manual review; no changes made.');
    const ledger=same[0]||await e.PaymentRefund.create({...scope,payment_record_id:payment.id,person_id:payment.person_id||'',
      purpose_type:'event',purpose_id:reg.id,provider:'sumup',provider_account_id:payment.provider_account_id,
      provider_transaction_id:payment.provider_transaction_id,provider_refund_id:proof.providerRefundEventId,
      provider_status:'REFUNDED',amount:Number(payment.amount),currency:payment.currency,status:'succeeded',
      reason:'Full original-payment refund already issued in SumUp',notes:'SumUp refund receipt '+proof.receiptNumber,
      requested_by_user_id:userId,requested_at:now.toISOString(),completed_at:proof.completedAt,source_system:'rallyhub_sumup_external'});
    if(!ledger?.id)throw Error('Refund audit record unverified; review the same SumUp receipt again.');
    const regWrite=await e.TournivalRegistration.updateMany({...scope,id:reg.id,tournament_id:tournamentId,
      registration_status:'withdrawn',payment_record_id:payment.id,payment_status:{$in:['paid','refunded']}},{$set:{payment_status:'refunded'}});
    if(regWrite.updated!==1)throw Error('Refund receipt recorded, but the withdrawn registration needs review. No money moved.');
    const paymentWrite=await e.PaymentRecord.updateMany({...key,external_refund_reconcile_lock_until:until,
      payment_status:{$in:['paid','refunded']}},{$set:{payment_status:'refunded',provider_status:'REFUNDED',
      amount_refunded:Number(payment.amount),last_refund_at:proof.completedAt}});
    if(paymentWrite.updated!==1)throw Error('Refund receipt recorded, but payment status needs review. No money moved.');
    return {refundId:ledger.id,alreadyRecorded:!!same.length};
  }finally{
    await e.PaymentRecord.updateMany({...key,external_refund_reconcile_lock_until:until},{$set:{external_refund_reconcile_lock_until:null}});
  }
}
