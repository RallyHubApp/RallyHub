// Reserve an empty record before entering personal information. Lost reservation
// responses may leave empty slots, never duplicate submitted medical reports.
export async function submitReserved(entity,scope,slotId,payload){
 const query={...scope,id:slotId,status:'reserved',reporter_id:payload.reporter_id,session_id:payload.session_id,source:payload.source,operation_id:payload.operation_id};
 const patch={...payload,status:'submitted'};
 const result=await entity.updateMany(query,{$set:patch});
 if(!result?.success||![0,1].includes(result.updated)||result.has_more)throw Error('Submission not confirmed');
 const rows=await entity.filter({...scope,id:slotId,reporter_id:payload.reporter_id,session_id:payload.session_id,source:payload.source,operation_id:payload.operation_id,status:'submitted'});
 if(rows.length!==1)throw Error('Submission not confirmed');
 const record=rows[0];
 for(const key of ['type','description','actions','outcome','witnesses','supplies'])if(record[key]!==patch[key])throw Error('Existing report differs; amendment required');
 if(Date.parse(record.incident_at)!==Date.parse(patch.incident_at))throw Error('Existing report differs; amendment required');
 if(JSON.stringify(record.people)!==JSON.stringify(patch.people))throw Error('Existing report differs; amendment required');
 if(JSON.stringify(record.stock_items??[])!==JSON.stringify(patch.stock_items??[]))throw Error('Existing stock selection differs');
 return {id:record.id,duplicate:result.updated===0};
}
