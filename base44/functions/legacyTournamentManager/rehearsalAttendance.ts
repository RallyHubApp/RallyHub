export function rehearsalAttendance(payload:any,id:string,checkedIn:boolean){
 const row=payload.rows.find((r:any)=>r.id===id);
 if(!row||row.status!=='confirmed'||!['paid','not_required','simulated'].includes(row.paymentStatus))throw Error('Check-in requires a confirmed, payment-complete registration');
 return {...payload,rows:payload.rows.map((r:any)=>r.id===id?{...r,checkedIn}:r)};
}
