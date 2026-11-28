// Quantity and applied movement IDs are changed together on one existing item.
export async function applyStockUsage(entity,scope,itemId,movementId,quantity,direction="use"){
 if(!['use','replenish'].includes(direction)||!Number.isInteger(quantity)||quantity<=0||!movementId)throw Error('Invalid movement');
 for(let attempt=0;attempt<3;attempt++){
 const rows=await entity.filter({...scope,id:itemId});
 if(rows.length!==1)throw Error('Item unavailable');
 const item=rows[0],applied=item.applied_movements||[];
 const prior=applied.find(x=>x.id===movementId);
 if(prior){if(prior.quantity!==quantity||(prior.direction||'use')!==direction)throw Error('Movement conflict');return {duplicate:true};}
 if(!Number.isInteger(item.quantity)||(direction==='use'&&item.quantity<quantity))throw Error('Insufficient stock');
 if(!Number.isInteger(item.revision)||applied.length>=500)throw Error('Stock reconciliation required');
 const r=await entity.updateMany({...scope,id:itemId,revision:item.revision},{$set:{quantity:item.quantity+(direction==='use'?-quantity:quantity),applied_movements:[...applied,{id:movementId,quantity,direction}],revision:item.revision+1}});
 if(r.success&&r.updated===1)return {duplicate:false};
 if(!r.success||r.updated!==0)throw Error('Stock update unconfirmed');
 }
 throw Error('Concurrent stock update; retry');
}
