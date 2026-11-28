import {applyStockUsage} from './stockPolicy.mjs';
export async function reconcileIncidentStock(entity,scope,report,items){
 if(report.status!=='submitted')throw Error('Submitted report required');
 if(!Array.isArray(items)||items.length>30)throw Error('Invalid supplies');
 const seen=new Set();
 for(const item of items){if(typeof item.itemId!=='string'||!item.itemId||seen.has(item.itemId)||!Number.isInteger(item.quantity)||item.quantity<1)throw Error('Invalid supply movement');seen.add(item.itemId);}
 const results=[];
 for(const item of items){try{results.push({itemId:item.itemId,...await applyStockUsage(entity,scope,item.itemId,'incident:'+report.id+':'+item.itemId,item.quantity)})}catch{results.push({itemId:item.itemId,pending:true})}}
 return results;
}
