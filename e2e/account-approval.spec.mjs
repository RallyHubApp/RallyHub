import {test,expect} from '@playwright/test';
const app='6a01dc00702b7dd2a2978c28';
const admin={id:'admin',email:'admin@example.test',full_name:'Admin',role:'admin',approval_status:'approved',active_tenant_id:'t',active_club_id:'c',active_club_role:'club_admin',kotc_role:'super_admin'};
for(const mobile of [false,true])test('approval failure, retry, queue removal and request isolation '+(mobile?'mobile':'desktop'),async({page})=>{
 if(mobile)await page.setViewportSize({width:390,height:844});
 let attempts=0;const calls=[];
 await page.addInitScript(()=>localStorage.setItem('base44_access_token','approval-test'));
 await page.route('**/api/apps/**',async route=>{
 const req=route.request(),path=new URL(req.url()).pathname;
 const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 if(path.includes('/public-settings/'))return json({id:app,public_settings:{}});
 if(path.endsWith('/entities/User/me')||path.endsWith('/auth/me'))return json(admin);
 if(path.includes('/functions/')){
 const name=path.split('/functions/')[1].split('/')[0];let b={};try{b=req.postDataJSON()||{}}catch{}
 calls.push(name+':'+(b.action||''));
 if(name==='adminUserTools'&&b.action==='list_users')return json({users:[{id:'u',email:'alice@example.test',full_name:'Alice Test',approval_status:'pending'},{id:'v',email:'bob@example.test',full_name:'Bob Test',approval_status:'pending'}]});
 if(name==='membershipRecord'&&b.action==='admin_link_candidates')return json({rows:[{person_id:'p',full_name:'Alice Test',email:'alice@example.test',payment_status:'paid'},{person_id:'q',full_name:'Bob Test',email:'bob@example.test',payment_status:'paid'}]});
 if(name==='membershipRecord'&&b.action==='admin_connect_account'){attempts++;await new Promise(r=>setTimeout(r,350));return attempts===1?json({error:'Rate limit exceeded. Retry after 42s.'},429):json({success:true,person_id:'p',player_id:'pl',user_id:'u'});}
 if(name==='securityContext')return json({success:true,context:null});
 return json({success:true,rows:[],items:[]});
 }
 if(path.includes('/entities/'))return json([]);
 return json({});
 });
 await page.goto('/app/admin?tab=linking');
 await expect(page.getByRole('heading',{name:'RallyHub Accounts & Approvals'})).toBeVisible({timeout:15000});
 const buttons=page.getByRole('button',{name:'Approve & connect'});
 await expect(buttons).toHaveCount(2);
 await buttons.first().click();
 await expect(page.getByRole('button',{name:'Approve & connect'})).toBeDisabled();
 await expect(page.getByText(/Rate limit exceeded/).first()).toBeVisible();
 await expect(buttons).toHaveCount(2);
 await buttons.first().click();
 await expect(page.getByText(/Alice Test — RallyHub account approved/).first()).toBeVisible();
 await expect(buttons).toHaveCount(1);
 expect(attempts).toBe(2);
 for(const key of ['membershipRecord:admin_dashboard_counts','membershipApplication:admin_count','guestAccessJourney:admin_pending_count','adminUserTools:pending_approval_count','memberMessaging:unread_count'])expect(calls).not.toContain(key);
 expect(calls.filter(x=>x==='membershipRecord:admin_link_candidates')).toHaveLength(1);
 expect(calls.filter(x=>x==='adminUserTools:list_users')).toHaveLength(1);
});

test('pending account grants and revokes scoped access without leaving the tab',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const account={id:'host-test',email:'social-only@example.test',full_name:'Social Only',role:'user',approval_status:'pending'};
 const writes=[],reads=[];
 let socialApproved=false;
 await page.addInitScript(()=>localStorage.setItem('base44_access_token','approval-test'));
 await page.route('**/api/apps/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname;
  const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(path.includes('/public-settings/'))return json({id:app,public_settings:{}});
  if(path.endsWith('/entities/User/me')||path.endsWith('/auth/me'))return json(admin);
  if(path.includes('/functions/')){
   const name=path.split('/functions/')[1].split('/')[0];let body={};try{body=req.postDataJSON()||{}}catch{}
   if(name==='adminUserTools'&&body.action==='list_users')return json({users:[account]});
   if(name==='adminUserTools'&&body.action==='set_approval')writes.push({name,body});
   if(name==='directoryAdminAccess')return json({authorised:true});
   if(name==='directoryClaim'&&body.action==='pending_account_claims'){
    reads.push(body);
    return json({success:true,claims:[
     {id:'claim-1',listingName:'Example Club',claimantName:account.full_name,claimantEmail:account.email,identityComplete:true,emailMatch:true,nameMatch:true,phoneMatch:true},
     {id:'claim-2',listingName:'Unverified Club',claimantName:account.full_name,claimantEmail:account.email,identityComplete:false},
    ]});
   }
   if(name==='directoryClaim'&&body.action==='review'){
    writes.push({name,body});return json({success:true,status:'approved'});
   }
   if(name==='socialTournivalTrial'&&body.action==='list_host_approvals')return json({hosts:socialApproved?[{id:account.id,email:account.email,name:account.full_name}]:[]});
   if(name==='socialTournivalTrial'&&body.action==='host_approval'){
    writes.push({name,body});socialApproved=body.decision==='approved';
    return json({email:body.email,decision:body.decision});
   }
   if(name==='securityContext')return json({success:true,context:null});
   return json({success:true,rows:[],items:[]});
  }
  if(path.includes('/entities/'))return json([]);
  return json({});
 });
 await page.goto('/app/admin?tab=approvals');
 const original=page.url();
 const pending=page.getByText('⏳ Pending club access',{exact:true});
 await expect(pending).toBeVisible({timeout:15000});
 await expect(page.getByRole('button',{name:'Approve club access',exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Directory approvals',exact:true})).toBeVisible();
 expect(reads).toEqual([]);
 await page.getByRole('button',{name:'Approve Social Host',exact:true}).click();
 await expect(page.getByText('Social Host access approved. Club and Directory access unchanged.',{exact:true})).toBeVisible();
 expect(page.url()).toBe(original);
 expect(writes).toEqual([{name:'socialTournivalTrial',body:{action:'host_approval',email:account.email,decision:'approved'}}]);
 await page.getByRole('button',{name:'Approved Social Hosts',exact:true}).click();
 const list=page.getByRole('region',{name:'Approved Social Hosts',exact:true});
 await expect(list.getByText(account.email,{exact:true})).toBeVisible();
 page.once('dialog',dialog=>dialog.accept());
 await list.getByRole('button',{name:'Revoke Social Host access',exact:true}).click();
 await expect(list.getByText('No approved Social Hosts.',{exact:true})).toBeVisible();
 expect(writes[1]).toEqual({name:'socialTournivalTrial',body:{action:'host_approval',email:account.email,decision:'revoked'}});
 await page.getByRole('button',{name:'Review Directory access',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Directory access for Social Only',exact:true});
 await expect(dialog.getByRole('heading',{name:'Example Club',exact:true})).toBeVisible();
 expect(reads).toEqual([{action:'pending_account_claims',accountId:account.id}]);
 expect(writes).toHaveLength(2);
 const approve=dialog.getByRole('button',{name:'Approve this listing only',exact:true});
 await expect(approve.nth(1)).toBeDisabled();
 page.once('dialog',dialog=>dialog.accept());
 await approve.first().click();
 await expect(dialog.getByText('Directory access approved for this listing.',{exact:true})).toBeVisible();
 expect(writes[2]).toEqual({name:'directoryClaim',body:{action:'review',claimId:'claim-1',decision:'approved',expectedClaimantUserId:account.id}});
 await page.keyboard.press('Escape');
 await expect(pending).toBeVisible();
 expect(page.url()).toBe(original);
 expect(writes).toHaveLength(3);
});
