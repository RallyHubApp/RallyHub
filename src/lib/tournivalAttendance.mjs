export function attendanceReadiness(state,rows){
 if(!Array.isArray(rows))throw Error('Attendance could not be verified');
 const ids=[...new Set((state.playerIds||[]).filter(id=>!(state.withdrawnPlayerIds||[]).includes(id)))];
 const present=new Set(rows.filter(r=>r.checkedIn&&r.status==='confirmed'&&['paid','not_required','simulated'].includes(r.paymentStatus)).map(r=>r.playerId));
 return {total:ids.length,ready:ids.filter(id=>present.has(id)).length,missing:ids.filter(id=>!present.has(id))};
}
