export function availableSessionResponses(row){
 if(row.cancelRequested)return [];
 if(row.existingBookingOnly)return ['confirmed','payment_due','payment_review','waiting','offered'].includes(row.status)?['cancel']:[];
 switch(row.status){
  case 'invited': return ['accept','decline'];
  case 'offered': return ['accept','decline'];
  case 'waiting': return ['decline'];
  case 'declined': case 'expired': return ['accept'];
  case 'cancelled': return row.canReaccept?['accept']:[];
  case 'confirmed': case 'payment_due': case 'payment_review': return ['cancel'];
  default: return [];
 }
}
