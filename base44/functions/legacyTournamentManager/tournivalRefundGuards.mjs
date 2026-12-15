export function isUnrefundedSumUpTransaction(transaction,payment,merchantCode){
  return transaction?.id===payment.provider_transaction_id &&
    transaction.merchant_code===merchantCode &&
    transaction.currency===payment.currency && Number(transaction.amount)===Number(payment.amount) &&
    transaction.status==='SUCCESSFUL' &&
    Array.isArray(transaction.events) &&
    !transaction.events.some(e=>!e?.type||['REFUND','CHARGE_BACK'].includes(e.type)) &&
    (transaction.transaction_events===undefined || (Array.isArray(transaction.transaction_events) &&
      !transaction.transaction_events.some(e=>!e?.event_type||['REFUND','CHARGE_BACK'].includes(e.event_type))));
}

export async function applyTournivalRefundToRegistration(entities,registration,tournament,completedAt){
  const scope={id:registration.id,tenant_id:tournament.tenant_id,tournament_id:tournament.id};
  // This conditional transition competes with the separate withdrawal operation.
  // Only whichever transitions Confirmed -> Withdrawn owns the capacity release.
  const transitioned=await entities.TournivalRegistration.updateMany({...scope,registration_status:'confirmed'},
    {$set:{payment_status:'refunded',registration_status:'withdrawn',checked_in_at:'',withdrawn_at:completedAt}});
  if(transitioned.updated===1){
    await entities.Tournament.updateMany({id:tournament.id,tenant_id:tournament.tenant_id,tournival_reserved_count:{$gt:0}},
      {$inc:{tournival_reserved_count:-1},$pull:{player_ids:registration.player_id}});
    return;
  }
  const archived=await entities.TournivalRegistration.updateMany({...scope,registration_status:'withdrawn'},
    {$set:{payment_status:'refunded'}});
  if(archived.updated!==1)throw Error('Refund issued; the registration needs reconciliation. Do not retry.');
}
