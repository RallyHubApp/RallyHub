/** Admin-only local CSV exports of already-loaded scoped registration data. No server writes. */
const BOM='\uFEFF';
const safe=value=>{
 const text=String(value??'').replace(/\r\n?/g,'\n');
 // Spreadsheet applications may interpret formula-looking values as executable cells.
 const escaped=/^[\s\u0000-\u001f]*[=+@\-]/.test(text)?"'"+text:text;
 return '"'+escaped.replaceAll('"','""')+'"';
};
const makeCsv=(headers,rows)=>BOM+[headers,...rows].map(row=>row.map(safe).join(',')).join('\r\n')+'\r\n';
const registrationColumns=['Registration ID','Name','Email','Mobile','Booking status','Payment status','Amount EUR','Refunded EUR','Attendance','Attendance revision','Created at'];
export function registrationRosterCsv(rows=[]){return makeCsv(registrationColumns,rows.map(r=>[r.id,r.name,r.email,r.mobile,r.status,r.paymentStatus,r.amount,r.refundedAmount,r.attendance,r.attendanceRevision,r.createdAt]));}
export function attendanceAuditCsv(rows=[]){return makeCsv(['Registration ID','Name','Email','Mobile','Booking status','Attendance outcome','Revision','Requires attendance review'],rows.filter(r=>['confirmed','cash_confirmed'].includes(r.status)).map(r=>[r.id,r.name,r.email,r.mobile,r.status,r.attendance||'not_marked',r.attendanceRevision,(r.attendance||'not_marked')==='not_marked'?'yes':'no']));}
export function exportReadiness(rows=[],{hasMore=false,initialPaymentReadComplete=false,extraReview=false}={}){
 const ids=new Set(),duplicateIds=[];
 for(const r of rows){if(!r?.id)continue;if(ids.has(r.id))duplicateIds.push(r.id);ids.add(r.id)}
 const warnings=[];
 if(hasMore)warnings.push('More registration pages remain; exports cover loaded records only');
 if(!initialPaymentReadComplete||extraReview)warnings.push('Payment data incomplete or discrepancies flagged; not a SumUp settlement report');
 if(duplicateIds.length)warnings.push('Duplicate registration IDs detected; investigate before relying on totals');
 return {loaded:rows.length,duplicateIds,warnings,complete:!hasMore&&!duplicateIds.length,settlementVerified:false};
}
export function safeExportFilename(eventId,kind){const clean=String(eventId||'event').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,60)||'event';return `rallyhub-${clean}-${kind}.csv`}

/** Export the already-authorised native host roster only. No emails, mobiles,
 * account IDs, payment data, medical details or external sends. A confirmed
 * member still awaiting check-in is marked Not checked in, never a no-show. */
export function nativeSessionAttendanceCsv(roster){
 if(!Array.isArray(roster?.rows)||!Number.isSafeInteger(roster.booked) || roster.booked<0)throw Error('Verified session roster required.');
 const confirmed=roster.rows.filter(r=>r?.status==='confirmed');
 const ids=new Set(confirmed.map(r=>r.personId));
 if(confirmed.length!==roster.booked||ids.size!==confirmed.length||[...ids].some(id=>typeof id!=='string'||!id.trim()))throw Error('Attendance roster is incomplete or duplicated.');
 const labels={present:'Present',no_show:'No-show',unmarked:'Not checked in'};
 const rows=[...confirmed].sort((a,b)=>String(a.displayName||'').localeCompare(String(b.displayName||''),'en-IE',{sensitivity:'base'})).map(r=>{
  const status=r.attendanceStatus??'unmarked';
  if(!Object.hasOwn(labels,status)||typeof r.displayName!=='string'||!r.displayName.trim()||r.displayName==='Name unavailable')throw Error('Attendance data requires review.');
  return [r.displayName,labels[status]];
 });
 return makeCsv(['Member','Attendance'],rows);
}
