export function isUnrefundedSumUpTransaction(transaction,payment,merchantCode){
  return transaction?.id===payment.provider_transaction_id &&
    transaction.merchant_code===merchantCode &&
    transaction.currency===payment.currency && Number(transaction.amount)===Number(payment.amount) &&
    transaction.status==='SUCCESSFUL' &&
    typeof transaction.refunded_amount==='number' && transaction.refunded_amount===0 &&
    (!transaction.events || (Array.isArray(transaction.events) &&
      !transaction.events.some(e=>['REFUND','CHARGE_BACK'].includes(e?.type))));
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
