import {reconcileIncidentStock} from './incidentStock.js';
import {validateReport} from './policy.js';
import {reportPayload} from './reportStore.js';
import {submitReserved} from './conditionalStore.js';
export async function handleSubmission(entity,scope,session,actor,body,stockEntity,{allowMissingVenue=false}={}){
 if(!allowMissingVenue&&!session.venue_id)throw Error('Venue reference required');
 if(typeof body.operationId!=='string'||!/^[a-zA-Z0-9_-]{16,80}$/.test(body.operationId))throw Error('Invalid operation identifier');
 if(body.action==='reserve'){
 const record=await entity.create({...scope,session_id:session.id,...(session.venue_id?{venue_id:session.venue_id}:{}),reporter_id:actor,source:body.source,operation_id:body.operationId,status:'reserved'});
 if(!record?.id)throw Error('Reservation not confirmed');
 return {success:true,slotId:record.id};
 }
 const errors=validateReport(body);if(errors.length)throw Error(errors.join('; '));
 if(typeof body.slotId!=='string'||!body.slotId)throw Error('Reservation required');
 const payload=reportPayload(body,scope,session,actor);
 const receipt=await submitReserved(entity,scope,body.slotId,payload);
 const movements=payload.stock_items.length?await reconcileIncidentStock(stockEntity,scope,{id:receipt.id,status:'submitted'},payload.stock_items):[];
 return {success:true,...receipt,movements};
}
