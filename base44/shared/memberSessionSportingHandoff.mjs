import {sessionAttendanceStatus} from './memberSessionHostOperations.mjs';

const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
const sameScope=(r,s)=>r?.tenant_id===s.tenantId&&r?.club_id===s.clubId;

/** Readiness for the existing KOTC/Tournival draft. Uses direct Person→Player
 * links, never name/email matching and never public player URLs. This is
 * an internal handoff plan; no draft, pairing or registration is changed. */
export function prepareSessionSportingHandoff({session,scope,link,players,names,eligiblePersonIds,selection='checked_in',directImport=false}){
 if(!session||session.tenantId!==scope?.tenantId||session.clubId!==scope?.clubId||session.rehearsalId!==scope?.rehearsalId||
    !session.active||session.cancelled||!sameScope(link,scope)||link.activity_id!==session.id||
    link.approved!==true||!token(link.target_id)||
    !(link.target_status==='Draft'||(link.format==='interclub'&&link.target_status==='draft'))||
    !['kotc','interclub','tournival'].includes(link.format)||!['checked_in','confirmed'].includes(selection)||
    (link.format==='interclub'&&!['pool','club_a','club_b'].includes(link.side))||!Array.isArray(players))return {status:'not_linked'};
 const eligible=new Set(eligiblePersonIds??[]);
 const roster=Object.values(session.rows??{}).filter(r=>r.status==='confirmed'&&eligible.has(r.personId)&&
  (session.feeMinor===0||r.paymentWaived===true||typeof r.paymentReference==='string'&&r.paymentReference.length>0)&&
  (selection==='confirmed'||sessionAttendanceStatus(session,r.personId)==='present'));
 const candidates=roster.map(r=>{
  const matching=players.filter(p=>sameScope(p,scope)&&p.person_id===r.personId&&p.status==='Active'&&p.relationship_type==='member'&&p.relationship_status==='active'&&token(p.id));
  const name=names.get(r.personId)||'Name unavailable';
  return {personId:r.personId,name,playerId:matching.length===1?matching[0].id:null};
 }).sort((a,b)=>a.name.localeCompare(b.name,'en-IE',{sensitivity:'base'})||a.personId.localeCompare(b.personId));
 const ids=candidates.map(r=>r.playerId);
 const duplicates=new Set(ids.filter(id=>id&&ids.indexOf(id)!==ids.lastIndexOf(id)));
 const preview={
  format:link.format,title:typeof link.title==='string'?link.title.slice(0,100):'Sporting draft',count:candidates.length,
  revision:session.revision,rows:candidates.map(r=>({name:r.name,verified:!!r.playerId&&!duplicates.has(r.playerId)})),
 };
 if(ids.some(id=>!id)||duplicates.size)return {status:'needs_player_links',preview};
 if(ids.length<(directImport?1:4))return {status:'not_enough_players',preview};
 return {status:'ready',preview,handoff:{format:link.format,targetId:link.target_id,
  occurrenceId:session.id,revision:session.revision,playerIds:ids,selection,
  tenantId:scope.tenantId,clubId:scope.clubId,rehearsalId:scope.rehearsalId,
  ...(link.format==='interclub'?{side:link.side}:{})}};
}
