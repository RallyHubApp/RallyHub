import {test, expect} from '@playwright/test';
const sample={id:'fixture-request',fullName:'Fixture Guest',email:'guest@example.invalid',status:'pending_approval',sessionId:'fixture-slot',nextDate:'2099-12-10',venueName:'Fixture Venue',day:'Thursday',start:'19:00'};
const route='/e2e/guest-admin.synthetic.html';
const tally=calls=>Object.fromEntries([...new Set(calls)].sort().map(k=>[k,calls.filter(v=>v===k).length]));
async function stub(page,{limit=false}={}){
 const calls=[], blocked=[], analytics=[]; let approved=false;
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='127.0.0.1'&&u.pathname==='/api/apps/fixture-only/analytics/track/batch'){analytics.push(u.pathname);return r.fulfill({status:200,json:{success:true}});}
  if(u.hostname!=='127.0.0.1'||u.pathname.startsWith('/api/')){blocked.push(u.origin+u.pathname);return r.abort();}
  return r.continue();
 });
 await page.route('**/__guest_admin_mock',async r=>{
  const p=r.request().postDataJSON(); const key=p.name+':'+p.action;calls.push(key);
  let body,status=200;
  if(key==='guestAccessJourney:admin_list')body={success:true,requests:[approved?{...sample,status:'approved',approvedSessionDate:sample.nextDate}:sample]};
  else if(key==='guestSessionBooking:admin_templates')body={success:true,sumupConfigured:true,templates:[{key:'fixture-slot',venueName:'Fixture Venue',weekday:'Thursday',start:'19:00',fee:4,payment:'cash'}]};
  else if(key==='guestSessionBooking:admin_list')body={success:true,sessions:[]};
  else if(key==='guestAccessJourney:admin_lifecycle')body={success:true,memberships:[],timeline:[]};
  else if(key==='guestAccessJourney:admin_approve'){
   await new Promise(a=>setTimeout(a,350));
   if(limit){status=429;body={error:'Rate limit exceeded'};}
   else{expect(p.requestId).toBe(sample.id);expect(p.sessionId).toBe(sample.sessionId);approved=true;body={success:true,emailSent:true};}
  }else{status=400;body={error:'Unexpected '+key};}
  return r.fulfill({status,json:body});
 });
 page.on('dialog',d=>d.accept());
 return {calls,blocked,analytics};
}
for(const {mode,limit,openHistory=false} of [
 {mode:'session',limit:false,openHistory:true},{mode:'session',limit:false},{mode:'session',limit:true},
 {mode:'crm',limit:false},{mode:'crm',limit:true},
])test(mode+' admin '+(limit?'429':openHistory?'successful approval with History open':'successful approval'),async({page})=>{
 const {calls,blocked,analytics}=await stub(page,{limit});await page.goto(route+'?app_id=fixture-only&mode='+mode);
 const button=page.getByRole('button',{name:/^Approve (?:&|and) send private link/});
 if(mode==='crm')await page.getByLabel('Date to offer').fill(sample.nextDate);
 await expect(button).toBeEnabled();
 if(mode==='crm')await expect.poll(()=>calls.filter(v=>v.endsWith(':admin_lifecycle')).length).toBe(1);
 const cold=tally(calls); expect(cold).toEqual({'guestAccessJourney:admin_list':1,'guestSessionBooking:admin_templates':1,...(mode==='crm'?{'guestAccessJourney:admin_lifecycle':1}:{})});
 let history={};
 if(openHistory){
  const before=calls.length;await page.getByRole('button',{name:'Load session bookings, attendance & history'}).click();await expect.poll(()=>calls.length).toBe(before+1);history=tally(calls.slice(before));expect(history).toEqual({'guestSessionBooking:admin_list':1});
 }
 const before=calls.length;
 // Dispatch two separate rapid taps within an in-flight interval; pending UI should suppress the second write.
 await button.click();
 await expect.poll(()=>calls.slice(before).filter(v=>v.endsWith(':admin_approve')).length).toBe(1);
 const busy=mode==='crm'?page.getByRole('button',{name:/Saving approval and sending email/}):button;
 await expect(busy).toBeDisabled();
 await busy.evaluate(el=>el.click());
 await expect(page.getByText(limit?/rate limit/i:mode==='session'?/Approved — confirmation email sent/:/Approval saved and invitation email sent/).first()).toBeVisible();
 await page.waitForTimeout(600);
 const post=tally(calls.slice(before));
 console.log(JSON.stringify({mode,limit,openHistory,cold,history,post,blocked,mockedAnalytics:analytics.length}));
 expect(blocked).toEqual([]);
 expect(post).toEqual({'guestAccessJourney:admin_approve':1,...(limit?{}:mode==='crm'?{'guestAccessJourney:admin_lifecycle':1,'guestAccessJourney:admin_list':1}:{'guestAccessJourney:admin_list':1,...(openHistory?{'guestSessionBooking:admin_list':1}:{})})});
});
