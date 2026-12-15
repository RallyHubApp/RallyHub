import {operationalRequest} from '@/lib/tournivalOperationalAdapter.mjs';
import {personDisplayName,displayNameMap,comparePersonDisplayNames} from '@/lib/personDisplayName.mjs';
import React,{useCallback,useEffect,useState,useRef} from 'react';
import {createPortal} from 'react-dom';
import {Button} from '@/components/ui/button';
import {base44} from '@/api/base44Client';
import {useQueryClient} from '@tanstack/react-query';
import {toast} from 'sonner';
import {registrationRead,checkInRequest} from './checkInRequest.mjs';
import TournivalAddPlayer from './TournivalAddPlayer';
import {canRegisterClubPlayer,displayedRegistrationCapacity} from './tournivalAddPlayer.mjs';
import PublicTournivalPlayer from '@/pages/PublicTournivalPlayer';

export default function TournivalRegistrations({tournament,isAdmin,previewOnly=false}) {
 const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[working,setWorking]=useState(null),[error,setError]=useState('');
 const queryClient=useQueryClient();
 const [capacity,setCapacity]=useState(null);
 const checkInBusy=useRef(false);
 const pendingCheckIn=useRef(new Set());
 const checkInQueue=useRef(Promise.resolve());
 const [pendingRows,setPendingRows]=useState([]);
 const [bulkSaving,setBulkSaving]=useState(false);
 const [bulkStatus,setBulkStatus]=useState('');
 const [adding,setAdding]=useState(false),[personalPath,setPersonalPath]=useState('');
 const [transfer,setTransfer]=useState(null),[targets,setTargets]=useState([]),[destination,setDestination]=useState('');
 const [preview,setPreview]=useState(null);
 const [reminder,setReminder]=useState(null);
 const invoke=useCallback(async payload=>{
  const res=await base44.functions.invoke('legacyTournamentManager',{
   ...operationalRequest(tournament,payload)
  });
  if(res?.data?.error)throw Object.assign(Error(res.data.error),{status:res.status||res.data.status});
  return res.data||{};
 },[tournament.id,tournament.rehearsalEventId]);
 const refresh=useCallback(async()=>{
  setReminder(null);
  try{
   setLoading(true);setError('');setBulkStatus('');
   const data=await registrationRead(tournament.id,invoke);
   setRows(data.registrations||[]);
   setCapacity(Number.isInteger(data.capacity)&&data.capacity>0?data.capacity:null);
  }catch(e){setError(e.message||'Cannot load registrations');}
  finally{setLoading(false);}
 },[invoke,tournament.id]);
 useEffect(()=>{refresh();},[refresh]);
 const act=async(row,action,more={})=>{
  if(working||checkInBusy.current)return;
  if(action==='tournival_check_in'){
   if(pendingCheckIn.current.has(row.id))return;
   pendingCheckIn.current.add(row.id);
   setPendingRows([...pendingCheckIn.current]);setError('');setBulkStatus('');
   // Accept each row independently, while sequencing writes to the shared rehearsal revision.
   const result=checkInQueue.current.then(()=>checkInRequest(invoke,row.id,more.checkedIn));
   checkInQueue.current=result.catch(()=>{});
   try{
    const data=await result;
    setRows(previous=>previous.map(r=>r.id===row.id?{...r,checkedIn:data.checkedIn}:r));
    toast.success(data.checkedIn?'Player checked in':'Check-in undone');
   }catch(e){setError(Number(e?.response?.status??e?.status)===429?'Check-in temporarily rate limited. Refresh or retry shortly.':e.message||'Check-in failed');}
   finally{pendingCheckIn.current.delete(row.id);setPendingRows([...pendingCheckIn.current]);}
   return;
  }
  if(pendingCheckIn.current.size)return;
  checkInBusy.current=true;
  try{
   setWorking(row.id);setError('');
   const data=await invoke({action,registrationId:row.id,...more});
   toast.success(data.message||'Registration updated');
   await refresh();
   await queryClient.invalidateQueries({queryKey:['tournament',tournament.id]});
  }catch(e){setError(e.message||'Action failed');}finally{checkInBusy.current=false;setWorking(null);}
 };
 const [externalRefund,setExternalRefund]=useState(null);
 const reviewExternal=async(row,review)=>{
  if(tournament.rehearsalEventId||!isAdmin||!row.canReconcileRefund||working||checkInBusy.current||pendingCheckIn.current.size)return;
  checkInBusy.current=true;setWorking(row.id);setError('');setBulkStatus('');
  try{
   if(!review){
    setRefundReview(null);
    const data=await invoke({action:'preview_tournival_external_refund',registrationId:row.id});
    if(!data.success||!data.receiptNumber||!data.providerRefundEventId)throw Error('SumUp receipt unverified. No changes were made.');
    setExternalRefund({...data,id:row.id});
   }else{
    const data=await invoke({action:'reconcile_tournival_external_refund',registrationId:row.id,
     confirmReconciliation:true,expectedReceiptNumber:review.receiptNumber,expectedRefundEventId:review.providerRefundEventId});
    if(!data.success||!data.refundId)throw Error('Receipt recording was not verified. Check the same SumUp receipt before retrying.');
    setExternalRefund(null);await refresh();
    toast.success('SumUp refund recorded. No payment or email was sent.');
   }
  }catch(e){setExternalRefund(null);setError(e?.response?.data?.error||e.message);}
  finally{checkInBusy.current=false;setWorking(null);}
 };
 const [refundReview,setRefundReview]=useState(null), [refundReason,setRefundReason]=useState('');
 const runRefund=async(row,review)=>{
  if(tournament.rehearsalEventId||!isAdmin||!row.canRefund||working||checkInBusy.current||pendingCheckIn.current.size)return;
  checkInBusy.current=true;setWorking(row.id);setError('');setBulkStatus('');
  try{
   if(!review){
    setExternalRefund(null);
    const data=await invoke({action:'preview_tournival_refund',registrationId:row.id});
    if(!data.success||data.currency!=='EUR'||!(data.amount>0))throw Error('Could not verify the refund amount.');
    setRefundReason('');setRefundReview({id:row.id,amount:data.amount});
   }else{
    if(refundReason.trim().length<5)return;
    const data=await invoke({action:'refund_tournival_registration',registrationId:row.id,expectedAmount:review.amount,reason:refundReason.trim(),confirmRefund:true});
    if(!data.success||data.paymentStatus!=='refunded')throw Error('Refund not verified. Check SumUp before retrying.');
    setRefundReview(null);await refresh();
    toast.success(data.emailSent?'Refund issued. Confirmation email sent.':'Refund issued. Review the confirmation email in Comms Centre.');
   }
  }catch(e){setRefundReview(null);setError(e?.response?.data?.error||e.message||'Refund could not be verified. Check SumUp before retrying.');}
  finally{checkInBusy.current=false;setWorking(null);}
 };
 const [refundNotice,setRefundNotice]=useState(null);
 const reviewRefundNotice=async(row,review)=>{
  if(tournament.rehearsalEventId||!isAdmin||!row.canReconcileRefund||row.paymentStatus!=='refunded'||working||checkInBusy.current)return;
  checkInBusy.current=true;setWorking(row.id);setError('');setBulkStatus('');
  try{
   if(!review){
    const data=await invoke({action:'preview_tournival_refund_notice',registrationId:row.id});
    if(!data.success||!data.reviewKey)throw Error('Could not preview the approved refund email.');
    setRefundNotice({...data,id:row.id});
   }else{
    const data=await invoke({action:'queue_tournival_refund_notice',registrationId:row.id,confirmQueue:true,reviewKey:review.reviewKey});
    if(!data.success)throw Error('Could not confirm the refund email queue. Nothing was sent.');
    setRefundNotice(null);
    setBulkStatus(data.queued?'Refund email queued. Open Communications Centre → Audiences to send it. Nothing was sent.':
      data.status==='sent'?'This refund email is already marked as sent. No duplicate was sent.':
      'An existing refund email entry needs review in Communications Centre → Audiences. Nothing new was sent.');
   }
  }catch(e){setRefundNotice(null);setError(e?.response?.data?.error||e.message);}
  finally{checkInBusy.current=false;setWorking(null);}
 };
 const [invite,setInvite]=useState('');
 const prepareInvite=async()=>{
  try{
   const data=await invoke({action:'create_tournival_registration_link'});
   if(!data.success||!data.path)throw Error('Registration link unavailable');
   setInvite(tournament.name+' — '+(tournament.start_date||'')+' '+(tournament.event_start_time||'')+'–'+(tournament.event_end_time||'')+'\n'+(tournament.location||'')+'\nRegister: '+window.location.origin+data.path);
  }catch(e){setError(e.message);}
 };
 const prepareTransfer=async row=>{try{setError('');setDestination('');setTargets((await invoke({action:'tournival_transfer_targets'})).targets||[]);setTransfer(row);}catch(e){setError(e.message);}};
 const confirmTransfer=async()=>{if(!transfer||!destination||working)return;try{setWorking(transfer.id);setError('');const data=await invoke({action:'tournival_transfer',registrationId:transfer.id,targetTournamentId:destination});setTransfer(null);await refresh();await queryClient.invalidateQueries({queryKey:['tournament',tournament.id]});toast.success(data.message||'Player transferred');}catch(e){setError(e.message);}finally{setWorking(null);}};
 const requestPayment=async (row,offer=false)=>{
  if(working)return;
  setWorking(row.id);setError('');
  setReminder(null);
  try{
   const firstRequest=row.status==='confirmed'&&row.paymentStatus==='not_required';
   if(firstRequest){
    if(!window.confirm('Create a €21 payment request for '+row.name+'? Their place remains reserved.'))return;
    const recovered=await invoke({action:'tournival_recover_unbilled',registrationId:row.id});
    if(!recovered.success)throw Error('Payment recovery failed');
    setRows(previous=>previous.map(r=>r.id===row.id?{...r,status:'pending_payment',paymentStatus:'pending',amountDue:recovered.amount}:r));
   }
   const data=await invoke({action:'tournival_payment_reminder',registrationId:row.id});
   if(data.alreadyPaid){await refresh();toast.success('Payment already received and reconciled');return;}
   const amount=new Intl.NumberFormat('en-IE',{style:'currency',currency:data.currency}).format(data.amount);
   const message=offer?`Hi ${String(data.name||'there').split(' ')[0]}, a place has become available for you at ${tournament.name}. Please confirm your place by paying ${amount} using your secure SumUp link:\n${data.checkoutUrl}\nThanks!`:`Hi ${String(data.name||'there').split(' ')[0]},  ${firstRequest?'your payment of':'just a reminder that your payment of'} ${amount} for ${tournament.name} (${tournament.start_date||''}) is outstanding. Please complete your payment using your secure SumUp link: \n${data.checkoutUrl}\nThanks!`;

   setReminder({id:row.id,name:data.name,mobile:data.mobile,message});
  }catch(e){setError(e?.response?.data?.error||e.message||'Payment reminder unavailable');}finally{setWorking(null);}
 };
 const nextWaitlisted=rows.filter(r=>r.status==='waitlisted').sort((a,b)=>(a.waitlistPosition||Infinity)-(b.waitlistPosition||Infinity)||String(a.registeredAt||'').localeCompare(String(b.registeredAt||'')))[0];
 const promote=async row=>{
  if(working||checkInBusy.current||!window.confirm('Offer the available place to '+row.name+' and create their payment request?'))return;
  checkInBusy.current=true;setWorking(row.id);setError('');
  try{
   const data=await invoke({action:'tournival_promote_waitlist',registrationId:row.id});
   if(!data.success||data.registrationId!==row.id)throw Error('Promotion requires review; refresh before retrying.');
   await refresh();
   await queryClient.invalidateQueries({queryKey:['tournament',tournament.id]});
   if(data.registrationStatus==='pending_payment')await requestPayment({...row,status:'pending_payment',paymentStatus:'pending'},true);
   toast.success('Place offered');
  }catch(e){await refresh();setError(e.message||'Promotion failed; refresh before retrying.');}
  finally{checkInBusy.current=false;setWorking(null);}
 };
 const whatsappNumber=value=>{let n=String(value||'').replace(/[^0-9]/g,'');if(n.startsWith('00'))n=n.slice(2);else if(n.startsWith('0'))n='353'+n.slice(1);return /^[1-9][0-9]{7,14}$/.test(n)?n:'';};
 const withdraw=row=>{
  const reason=window.prompt('Reason for withdrawal (required):');
  if(reason?.trim().length>=3)act(row,'tournival_withdraw',{reason:reason.trim()});
 };
 const openPreview=async r=>{
  if(tournament.rehearsalEventId){window.open('/tournival/rehearsal/'+tournament.rehearsalEventId+'/player/'+encodeURIComponent(r.playerId),'_blank','noopener,noreferrer');return;}
  try{setError('');const response=await base44.functions.invoke('tournivalPlayerPortal',{action:'organiser_preview',tournamentId:tournament.id,registrationId:r.id});if(!response.data?.success)throw Error(response.data?.error||'Preview unavailable');setPreview({...response.data,registrationId:r.id});}
  catch(e){setError(e.message||'Preview unavailable');}
 };
 const confirmedRows=rows.filter(r=>r.status==='confirmed').sort((a,b)=>comparePersonDisplayNames(a.name,b.name));
 const displayedRows=[...confirmedRows,...rows.filter(r=>r.status!=='confirmed')];
 const eligible=r=>r.status==='confirmed'&&['paid','not_required','simulated'].includes(r.paymentStatus);
 const notCheckedIn=confirmedRows.filter(r=>eligible(r)&&!r.checkedIn);
 const previewRows=confirmedRows;
 const checkInAll=async()=>{
  if(!isAdmin||working||loading||checkInBusy.current||pendingCheckIn.current.size||!notCheckedIn.length)return;
  const ids=notCheckedIn.map(r=>r.id);
  if(!window.confirm('Check in '+ids.length+' '+(ids.length===1?'player':'players')+'? Undo check-in for anyone who is not there before commencing play.'))return;
  checkInBusy.current=true;setBulkSaving(true);setError('');setBulkStatus('');
  try{
   const data=await invoke({action:'tournival_check_in_all',registrationIds:ids});
   if(!data.success||!Array.isArray(data.confirmedIds))throw Error('Bulk check-in not confirmed. Refresh to see who is checked in.');
   const confirmedIds=new Set(ids.filter(id=>data.confirmedIds.includes(id)));
   setRows(previous=>previous.map(r=>confirmedIds.has(r.id)?{...r,checkedIn:true}:r));
   if(confirmedIds.size<ids.length)setError(confirmedIds.size+' of '+ids.length+' check-ins confirmed. Refresh and retry the remaining players before starting.');
   else setBulkStatus(ids.length+' '+(ids.length===1?'player':'players')+' checked in. Use Undo check-in for anyone who is not there.');
  }catch(e){setError(Number(e?.response?.status??e?.status)===429?'Check-in temporarily rate limited. Refresh before retrying.':e.message||'Bulk check-in failed. Refresh before retrying.');}
  finally{checkInBusy.current=false;setBulkSaving(false);}
 };
 return <section className="glass rounded-xl p-4 space-y-3">
  {preview&&createPortal(<div role="dialog" aria-modal="true" aria-label="Organiser player page preview" className="fixed inset-0 z-[10000] overflow-y-auto bg-black/75 p-3 sm:p-8">
   <div className="mx-auto max-w-3xl rounded-xl bg-background p-3">
    <div className="mb-3 flex items-center justify-between gap-3"><div><strong>Organiser preview — {personDisplayName(preview.player.name)}</strong><p className="text-xs text-muted-foreground">Read-only preview. No payment required; no personal access link is issued.</p></div><Button onClick={()=>setPreview(null)}>Close preview</Button></div>
    <PublicTournivalPlayer previewData={preview} previewRegistrationId={preview.registrationId} />
   </div>
  </div>,document.body)}
  {previewOnly?<div className="space-y-3"><h3 className="font-semibold">Player Link Preview</h3><p className="text-sm">Select a confirmed player to preview their current published personal page.</p>{loading?<p>Loading registrations…</p>:error?<p role="alert">{error}</p>:<><Button disabled={!previewRows.length} onClick={()=>openPreview(previewRows.find(r=>r.name?.trim().toLowerCase()==='brian moore')||previewRows[0])}>Open player preview</Button><select aria-label="Select player to preview" className="block border rounded p-2 w-full" value="" onChange={e=>{const r=previewRows.find(r=>r.id===e.target.value);if(r)openPreview(r);}}><option value="">Choose another player</option>{previewRows.map(r=><option key={r.id} value={r.id}>{personDisplayName(r.name)}</option>)}</select>{!previewRows.length&&<p>No confirmed players yet.</p>}</>}</div>:<>
  <div className="flex justify-between items-center">
   <div><h3 className="font-semibold">Tournival Registrations & Check-in</h3>
    <p className="text-xs text-muted-foreground">Only confirmed and paid/free registrations may check in.</p></div>
   <Button size="sm" variant="outline" disabled={!!working||loading||bulkSaving||pendingRows.length>0} onClick={refresh}>Refresh</Button>
  </div>
  {isAdmin&&!tournament.rehearsalEventId&&<div className="flex flex-wrap gap-2"><Button variant="outline" onClick={prepareInvite}>Prepare WhatsApp invitation</Button>{invite&&<><Button variant="outline" onClick={()=>window.open('https://wa.me/?text='+encodeURIComponent(invite),'_blank','noopener,noreferrer')}>Share via WhatsApp</Button><Button variant="outline" onClick={()=>navigator.clipboard.writeText(invite).then(()=>toast.success('Invitation copied')).catch(()=>toast.error('Copy failed'))}>Copy invitation</Button></>}</div>}
  {isAdmin&&canRegisterClubPlayer(tournament)&&<Button onClick={()=>setAdding(!adding)}>Add Player</Button>}
  {adding&&<TournivalAddPlayer tournament={tournament} disabled={!!working||bulkSaving||pendingRows.length>0} onAdded={result=>{setPersonalPath(result.personalPath||'');setAdding(false);void refresh();toast.success('Player added to the roster and Check-in');}}/>}
  {transfer&&<div className="border rounded-lg p-3 space-y-2"><strong>Transfer {personDisplayName(transfer.name)}</strong><p className="text-sm">Original payment and personal link retained. No additional payment.</p><select className="block border rounded p-2 w-full" value={destination} onChange={e=>setDestination(e.target.value)}><option value="">Select destination</option>{targets.map(t=><option key={t.id} value={t.id}>{t.name} — {t.date} {t.time} ({t.available} places)</option>)}</select>{!targets.length&&<p>No eligible destination with available places.</p>}<Button disabled={!destination||!!working} onClick={confirmTransfer}>Confirm transfer</Button> <Button variant="outline" disabled={!!working} onClick={()=>setTransfer(null)}>Cancel</Button></div>}
  {personalPath&&<p>Personal player link: <a className="underline" href={personalPath}>Open player page</a> <Button variant="outline" onClick={()=>navigator.clipboard.writeText(window.location.origin+personalPath)}>Copy link</Button></p>}
  {!loading&&!error&&(()=>{const active=rows.filter(r=>['confirmed','pending_payment'].includes(r.status)),cap=displayedRegistrationCapacity(tournament,capacity);return <div className="space-y-2"><strong>{active.length} {tournament.rehearsalEventId?'in the rehearsal roster':'registered'}</strong>{!tournament.rehearsalEventId&&cap!==null&&<><p className="text-xs text-muted-foreground">Registration cap: {cap} · {Math.max(0,cap-active.length)} places left</p><progress aria-label="Registration capacity" className="w-full" value={active.length} max={cap}/></>}<div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">{[['Paid',active.filter(r=>r.paymentStatus==='paid').length],['Complimentary',active.filter(r=>r.paymentReference==='manual:complimentary').length],['Awaiting payment',active.filter(r=>r.status==='pending_payment').length],['Checked in',active.filter(r=>r.checkedIn).length],['Waitlist',rows.filter(r=>r.status==='waitlisted').length]].map(([label,n])=><div className="border rounded p-2" key={label}>{label}: <strong>{n}</strong></div>)}</div></div>})()}
  {isAdmin&&!loading&&confirmedRows.some(eligible)&&<div className="flex flex-wrap items-center gap-2">
   <Button disabled={!!working||bulkSaving||pendingRows.length>0||!notCheckedIn.length} onClick={checkInAll}>
    {bulkSaving?'Checking in…':notCheckedIn.length?'Check in all ('+notCheckedIn.length+')':'All eligible players checked in'}
   </Button>
   <span className="text-xs text-muted-foreground">Confirmed players A–Z. Use Undo check-in for anyone who is not there.</span>
  </div>}
  {bulkStatus&&<p role="status" className="text-sm">{bulkStatus}</p>}
  {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
  {loading?<p className="text-xs">Loading registrations…</p>:
   <div className="space-y-2">
    {rows.length===0&&<p className="text-sm">No registered players yet.</p>}
    {displayedRows.map(r=><article className="border border-border rounded-lg p-3 text-xs space-y-1" key={r.id}>
      <div className="flex justify-between gap-2"><span className="font-semibold">{personDisplayName(r.name)}</span>
       <span>{r.status?.replaceAll('_',' ')}</span></div>
      <p className="text-muted-foreground">{r.email} · Payment: {r.paymentStatus}</p>
      {r.waitlistPosition&&<p>Waitlist #{r.waitlistPosition}</p>}
      <p>{r.checkedIn?'Checked in':'Not checked in'}</p>
      {isAdmin&&<div className="flex flex-wrap gap-2">
       <Button size="sm" variant="outline" onClick={()=>openPreview(r)}>View Player Page</Button>
       {eligible(r)&&
        <Button disabled={!!working||bulkSaving||pendingRows.includes(r.id)} size="sm" onClick={()=>act(r,'tournival_check_in',{checkedIn:!r.checkedIn})}>
          {pendingRows.includes(r.id)?'Saving check-in…':r.checkedIn?'Undo check-in':'Check in'}</Button>}
       {r.status==='confirmed'&&!r.checkedIn&&['paid','not_required','simulated'].includes(r.paymentStatus)&&['Draft','Registration Open'].includes(tournament.status)&&<Button disabled={!!working} variant="outline" size="sm" onClick={()=>prepareTransfer(r)}>Transfer Player</Button>}
       {r.id==='6b11e081f587f5f720c9c1f6'&&r.status==='confirmed'&&r.paymentStatus==='not_required'&&!r.paymentReference&&!r.checkedIn&&<Button disabled={!!working} size="sm" onClick={()=>requestPayment(r)}>Create €21 Payment Request</Button>}
       {r.status==='pending_payment'&&['pending','failed','expired'].includes(r.paymentStatus)&&<Button disabled={!!working||pendingRows.length>0} variant="outline" size="sm" onClick={()=>tournament.rehearsalEventId
        ?window.confirm('Simulate payment for this rehearsal player? No charge or message will occur.')&&act(r,'tournival_simulate_payment')
        :requestPayment(r)}>{tournament.rehearsalEventId?'Simulate payment':'Request Payment via WhatsApp'}</Button>}
       {r.id===nextWaitlisted?.id&&['Draft','Registration Open'].includes(tournament.status)&&rows.filter(x=>['confirmed','pending_payment'].includes(x.status)).length<(capacity??tournament.max_players??32)&&<Button disabled={!!working} size="sm" onClick={()=>promote(r)}>Offer Place & Request Payment</Button>}
       {r.canReconcileRefund&&!tournament.rehearsalEventId&&externalRefund?.id!==r.id&&<Button disabled={!!working||bulkSaving||pendingRows.length>0} variant="outline" size="sm" onClick={()=>reviewExternal(r,null)}>Record existing SumUp refund</Button>}
       {r.canRefund&&!tournament.rehearsalEventId&&refundReview?.id!==r.id&&<Button disabled={!!working||bulkSaving||pendingRows.length>0} variant="outline" size="sm" onClick={()=>runRefund(r,null)}>Refund payment</Button>}
       {r.canReconcileRefund&&r.paymentStatus==='refunded'&&!tournament.rehearsalEventId&&refundNotice?.id!==r.id&&<Button disabled={!!working} variant="outline" size="sm" onClick={()=>reviewRefundNotice(r,null)}>Review refund confirmation</Button>}
       {r.status!=='withdrawn'&&<Button disabled={!!working} variant="outline" size="sm" onClick={()=>withdraw(r)}>Withdraw</Button>}
      </div>}
      {isAdmin&&r.canReconcileRefund&&externalRefund?.id===r.id&&!tournament.rehearsalEventId&&<div className="space-y-2 border rounded-lg p-3" role="group" aria-label="Review existing SumUp refund">
       <strong>Record existing €{externalRefund.amount.toFixed(2)} refund?</strong>
       <p>SumUp refund receipt {externalRefund.receiptNumber}. This updates the payment record only. No money or email will be sent.</p>
       <Button disabled={!!working} onClick={()=>reviewExternal(r,externalRefund)}>{working?'Recording receipt…':'Record refund'}</Button> <Button variant="outline" disabled={!!working} onClick={()=>setExternalRefund(null)}>Cancel</Button>
      </div>}
      {isAdmin&&r.canRefund&&refundReview?.id===r.id&&!tournament.rehearsalEventId&&<div className="space-y-2 border rounded-lg p-3" role="group" aria-label="Review refund">
       <strong>Refund €{refundReview.amount.toFixed(2)} to the original payment method?</strong>
       <p>They stay withdrawn. The refund is real and may trigger the club's refund confirmation email.</p>
       <label className="block">Reason for refund<input className="block w-full border rounded p-2" maxLength={500} value={refundReason} onChange={e=>setRefundReason(e.target.value)}/></label>
       <Button disabled={!!working||refundReason.trim().length<5} onClick={()=>runRefund(r,refundReview)}>{working?'Confirming refund…':'Confirm refund'}</Button> <Button variant="outline" disabled={!!working} onClick={()=>setRefundReview(null)}>Cancel</Button>
      </div>}
      {isAdmin&&refundNotice?.id===r.id&&<div className="space-y-2 border rounded-lg p-3" role="group" aria-label="Review refund confirmation">
       <p>To: {refundNotice.to}</p><p><strong>{refundNotice.subject}</strong></p>
       <iframe title="Branded refund email preview" sandbox="" referrerPolicy="no-referrer" srcDoc={refundNotice.html} className="h-96 w-full rounded border bg-white"/>
       <p>Queueing does not send anything. Send the reviewed email individually in <a className="underline" href="/app/communications">Communications Centre</a> → Audiences.</p>
       <Button disabled={!!working} onClick={()=>reviewRefundNotice(r,refundNotice)}>Queue approved email</Button> <Button variant="outline" disabled={!!working} onClick={()=>setRefundNotice(null)}>Cancel</Button>
      </div>}
      {isAdmin&&reminder?.id===r.id&&r.status==='pending_payment'&&['pending','failed','expired'].includes(r.paymentStatus)&&<div className="border rounded-lg p-3 space-y-2">
       <strong>Payment reminder for {personDisplayName(reminder.name)}</strong>
       <label className="block">WhatsApp mobile number (editable for this reminder)<input type="tel" className="block border rounded p-2 w-full" value={reminder.mobile} onChange={e=>setReminder({...reminder,mobile:e.target.value})}/></label>
       <p className="text-muted-foreground">Changing this number does not change the player's saved contact details.</p>
       <textarea aria-label="Payment reminder message" className="block border rounded p-2 w-full min-h-28" readOnly value={reminder.message}/>
       {!whatsappNumber(reminder.mobile)&&<p>Enter a valid number to open WhatsApp, or copy the message below.</p>}
       <div className="flex flex-wrap gap-2">
        {whatsappNumber(reminder.mobile)&&<><a className="underline p-2" href={'whatsapp://send?phone='+whatsappNumber(reminder.mobile)+'&text='+encodeURIComponent(reminder.message)}>Open WhatsApp app</a>
        <a className="underline p-2" href={'https://web.whatsapp.com/send?phone='+whatsappNumber(reminder.mobile)+'&text='+encodeURIComponent(reminder.message)} target="_blank" rel="noopener noreferrer">Open WhatsApp Web</a></>}
        <Button size="sm" variant="outline" onClick={()=>navigator.clipboard.writeText(reminder.message).then(()=>toast.success('Payment reminder copied')).catch(()=>toast.error('Copy failed'))}>Copy Payment Reminder</Button>
        <Button size="sm" variant="outline" onClick={()=>navigator.clipboard.writeText(reminder.message.match(/https:\/\/[^\s]+/)?.[0]||'').then(()=>toast.success('Payment link copied')).catch(()=>toast.error('Copy failed'))}>Copy Payment Link</Button>
        <Button size="sm" variant="outline" onClick={()=>setReminder(null)}>Close</Button>
       </div>
       <p>No message is sent until you press Send in WhatsApp.</p>
      </div>}
    </article>)}
   </div>}
 </>}
 </section>;
}
