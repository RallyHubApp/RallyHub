import {decodeSportState,encodeSportState} from './sportStorage.ts';
// Canonical Tournival match projection; never read rehearsal entities.
export async function tournivalMatches(base44:any,t:any,tenantId:string){
 const rows=await base44.asServiceRole.entities.TournivalSession.filter({tenant_id:tenantId,tournament_id:t.id},'-created_date',2);
 if(rows.length>1)throw Error('Duplicate Tournival sessions');
 let s:any;try{s=rows.length?await decodeSportState(rows[0].state_json):typeof t.kotc_state==='string'?JSON.parse(t.kotc_state):t.kotc_state;}catch{throw Error('Invalid Tournival state');}
 if(!s||s.rehearsal||s.demo_mode||s.exclude_from_aggregates)return [];
 if(rows.length&&s.status!=='Completed')return [];
 const matches:any[]=[];const seen=new Set<string>();
 const add=(id:string,a:any[],b:any[],r:any,round:any,court:any,stage:any=null)=>{
 if(!r||!['A','B'].includes(r.winner)||a.length!==2||b.length!==2||new Set([...a,...b]).size!==4||[...a,...b].some(x=>!x)||seen.has(id))return;
 if(!Number.isFinite(Number(r.scoreA))||!Number.isFinite(Number(r.scoreB)))return;
 seen.add(id);matches.push({id:'tournival:'+t.id+':'+id,teamA:a.map(String),teamB:b.map(String),scoreA:Number(r.scoreA),scoreB:Number(r.scoreB),winner:r.winner,round,court,stage});
 };
 if(Array.isArray(s.matches)&&s.matches.length){for(const m of s.matches)if(m.status==='completed')add(String(m.id),m.teamA||[],m.teamB||[],m.result,m.round,m.completedCourt||m.court);}
 else for(const r of s.rounds||[])for(const c of r.courts||[])add(r.roundNumber+':'+c.courtNumber,c.teamA||[],c.teamB||[],s.results?.[r.roundNumber]?.[c.courtNumber],r.roundNumber,c.courtNumber);
 for(const m of s.knockoutState?.bracket||[])if(m.pair1&&m.pair2)add(String(m.id),[m.pair1.player1?.id,m.pair1.player2?.id],[m.pair2.player1?.id,m.pair2.player2?.id],m.result,null,m.court,m.stage);
 return matches;
}
