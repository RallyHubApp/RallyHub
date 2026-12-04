const fields={
 SafetyVenueProfile:{venue_id:180,eircode:12,aed_location:500,ambulance_access:500,kit_location:500},
 SafetyFirstAider:{person_id:180,qualification:180,expires_at:40,status:['active','inactive']},
 SafetyKitItem:{kit_id:180,item_name:180,quantity:'number',minimum_quantity:'number',expiry:40},
 SafetyFollowUp:{incident_id:180,assigned_to:180,due_at:40,status:['open','closed'],kind:['welfare','corrective'],notes:2000},
 SafetyGuidance:{topic:180,content:12000,source_url:1000}
};
export const managedTypes=Object.keys(fields);
export function adminPayload(type,input){
 if(!managedTypes.includes(type)||!input||typeof input!=='object')throw Error('Unsupported management record');
 const result={};
 for(const [key,rule] of Object.entries(fields[type])){
 const v=input[key];
 if(rule==='number'){if(!Number.isInteger(v)||v<0||v>100000)throw Error('Invalid '+key);}
 else if(Array.isArray(rule)){if(!rule.includes(v))throw Error('Invalid '+key);}
 else if(typeof v!=='string'||v.length>rule)throw Error('Invalid '+key);
 if(['expires_at','due_at'].includes(key)&&!Number.isFinite(Date.parse(v)))throw Error('Invalid '+key);
 if(key==='expiry'&&v&&!Number.isFinite(Date.parse(v)))throw Error('Invalid expiry');
 result[key]=typeof v==='string'?v.trim():v;
 }
 for(const key of ['venue_id','person_id','qualification','kit_id','item_name','incident_id','assigned_to','topic','content','source_url'])if(key in result&&!result[key])throw Error('Required '+key);
 if(type==='SafetyGuidance'){if(!/^https:\/\//.test(result.source_url))throw Error('HTTPS source required');result.status='draft';result.version=1;}
 return result;
}
