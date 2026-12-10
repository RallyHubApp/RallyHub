import {test,expect} from '@playwright/test';
const local=process.env.RH_TEST_ORIGIN||'http://127.0.0.1:5173';
const clubSlug='test-only-club', venueId='test-only-venue';
const listing={base:{id:clubSlug,name:'Network fixture club',slug:clubSlug,listingType:'club',county:'Clare'},profile:{venues:[{id:venueId,name:'Network fixture venue'}],sessions:[]},contactProtection:'protected-v1',verificationStatus:'verified'};
async function rig(page, {mode='',flaky=false}={}) {
 let listAttempts=0; const requests=[], faults=[];
 page.on('pageerror', e=>faults.push(e.message));
 if(mode){page.on('requestfailed',q=>console.log('RH_NET_FAILED',q.url(),q.failure()?.errorText));page.on('response',x=>{if(x.status()>=400)console.log('RH_NET_HTTP',x.status(),x.url());});}
 await page.context().route('**/*',async r=>{
  const q=r.request(), u=new URL(q.url()), path=u.pathname;
  if(u.origin===local && !path.startsWith('/api/')) return r.continue();
  if(!path.startsWith('/api/'))return r.abort();
  let body={};try{body=q.postDataJSON()||{}}catch{}
  const fn=path.match(/\/functions\/([^/]+)/)?.[1];
  const entity=path.match(/\/entities\/([^/]+)/)?.[1];
  const key=fn?(fn+':'+(body.action||'-')):path.includes('/public-settings/')?'public-settings':path.endsWith('/me')?'auth-me':entity?('entity:'+entity):path;
  requests.push(key);
  let json={success:true},status=200;
  if(key==='public-settings') json={id:'synthetic',public_settings:{}};
  else if(key==='auth-me') json={id:'rate-test-user',email:'synthetic@example.test',full_name:'Synthetic User',role:mode==='admin'?'admin':'user',active_club_id:'rate-test-club',active_tenant_id:'rate-test-tenant',club_id:'rate-test-club',tenant_id:'rate-test-tenant',membership_status:'active',approval_status:'approved',active_club_role:mode==='admin'?'club_admin':'member',active_club_name:'Synthetic Club'};
  else if(fn==='securityContext') json={success:true,context:{clubId:'rate-test-club',tenantId:'rate-test-tenant'}};
  else if(entity==='ClubUserAccess') json=[{id:'offline-member-grant',user_id:'rate-test-user',status:'active',tenant_id:'rate-test-tenant',club_id:'rate-test-club',role:'member',permission_bundle:'member'}];
  else if(entity==='Club') json=[{id:'rate-test-club',tenant_id:'rate-test-tenant',name:'Synthetic Club',slug:'synthetic-club',status:'active'}];
  else if(entity) json=[];
  else if(fn==='directoryListingProfile'){
   ++listAttempts;
   if(body.action==='public_list') json={success:true,listings:{[clubSlug]:listing}};
   if(body.action==='public_get') json=body.listingSlug===clubSlug
    ? {success:true,listingSlug:clubSlug,...listing}
    : {success:true,listingSlug:body.listingSlug,base:null,profile:null,verificationStatus:'unclaimed'};
   if(body.action==='private_get'){
    if(mode==='admin') json={success:true,listingSlug:body.listingSlug,visibility:'preview_only',...listing,base:{...listing.base,name:'Synthetic private preview',slug:body.listingSlug}};
    else { status=401;json={error:'Sign in required'}; }
   }
   if(flaky&&listAttempts===1){status=429;json={error:'Directory temporarily busy'};}
  }
  else if(fn==='directoryCategory') json={categories:[]};
  else if(fn==='publicEvents') json={events:[]};
  else if(fn==='memberPortal') json={success:true,member:{id:'rate-test-user',name:'Synthetic User'},club:{id:'rate-test-club',name:'Synthetic Club'},snapshot:{member:{id:'rate-test-user',name:'Synthetic User'},club:{id:'rate-test-club',name:'Synthetic Club'}},relationship:{status:'active'},announcements:[],sessions:[],bookings:[],enoughData:false};
  else if(fn==='cccActivity') json={success:true,hosts:[],templates:[],events:[],courts:[],activities:[],rows:[],queue:[],items:[],groups:[],data:[],summary:{}};
  else if(fn==='clubNotifications') json={success:true,groups:[]};
  else if(fn==='performanceAnalytics') json={success:true,rows:[]};
  else if(fn==='siteAnalytics') json={enabled:false};
  return r.fulfill({status,json,headers:{'Access-Control-Allow-Origin':local,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'*'}});
 });
 return {requests,faults};
}
const directory='directoryListingProfile:public_list';
function line(name,calls){const counts=Object.fromEntries([...new Set(calls)].sort().map(k=>[k,calls.filter(x=>x===k).length]));console.log('RH_EVIDENCE '+JSON.stringify({name,total:calls.length,counts}));return counts;}
for(const slug of ['', 'clubs','events','coaching','equipment','holidays','other']){
 test('Directory flow '+(slug||'index'),async({page})=>{
  const {requests,faults}=await rig(page);
  const target=slug?'/directory/category/'+slug:'/directory';
  await page.goto(local+target);
  await expect(page.getByTestId('directory-category-choices')).toBeVisible({timeout:15000});
  await expect.poll(()=>requests.filter(x=>x===directory).length).toBe(1);
  await page.waitForTimeout(600);
  line('cold:'+target,requests);
  const cut=requests.length;
  await page.getByLabel('Search RallyHub directory').fill('network fixture');
  await page.waitForTimeout(750);
  const search=line('filter:'+target,requests.slice(cut));
  expect(search[directory]||0).toBe(0);
  const reopen=requests.length;
  await page.reload();
  await expect(page.getByTestId('directory-category-choices')).toBeVisible({timeout:15000});
  await page.waitForTimeout(600);
  const warm=line('warm-reopen:'+target,requests.slice(reopen));
  expect(warm[directory]||0).toBe(0);
  expect(faults).toEqual([]);
 });
}
test('Directory injected 429 and recovery',async({page})=>{
 const {requests}=await rig(page,{flaky:true});
 await page.goto(local+'/directory');
 await expect(page.getByText('Network fixture club',{exact:true}).first()).toBeVisible({timeout:15000});
 const calls=line('directory-one-429',requests);
 expect(calls[directory]).toBe(2);
});
for(const mode of ['member','admin'])test('RallyHub '+mode+' home cold and tab revisit',async({page})=>{
 const {requests,faults}=await rig(page,{mode});
 await page.addInitScript(()=>localStorage.setItem('base44_access_token','synthetic-offline-only'));
 await page.goto(local+'/app',{waitUntil:'domcontentloaded'});
 await expect(page.getByRole('heading',{name:mode==='member'?/Hi Member/i:/^Dashboard$/i})).toBeVisible({timeout:15000});
 await expect(page).toHaveURL(/\/app(?:\?.*)?$/);
 await expect.poll(()=>requests.filter(k=>k=== (mode==='member'?'memberPortal:self':'membershipRecord:admin_dashboard_counts')).length,{timeout:15000}).toBeGreaterThan(0);
 await page.waitForTimeout(850);
 const calls=line(mode+'-cold',requests);
 const cut=requests.length;
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await page.waitForTimeout(850);
 line(mode+'-immediate-focus',requests.slice(cut));
 expect(faults).toEqual([]);
 expect(calls['auth-me']).toBeGreaterThan(0);
});

const detail='directoryListingProfile:public_get';
for(const [target, fixture] of [
 ['/directory/'+clubSlug,'Network fixture club'],
 ['/pickleball-venues/'+clubSlug+'/'+venueId,'Network fixture venue'],
]){
 for(const warm of [false,true]) test('Scoped detail '+target+' '+(warm?'warm':'cold'),async({page})=>{
  const {requests,faults}=await rig(page);
  if(warm) await page.addInitScript(({slug,entry})=>localStorage.setItem('rallyhub.publicDirectory.v3',JSON.stringify({savedAt:Date.now(),listings:{[slug]:entry}})),{slug:clubSlug,entry:listing});
  await page.goto(local+target);
  await expect(page.getByRole('heading',{name:fixture,exact:true})).toBeVisible({timeout:15000});
  expect(faults).toEqual([]);
  const counts=line((warm?'warm-detail:':'cold-detail:')+target,requests);
  expect(counts[directory]||0).toBe(warm?0:Number(process.env.RH_DETAIL_BEFORE==='1'));
  expect(counts[detail]||0).toBe(warm||process.env.RH_DETAIL_BEFORE==='1'?0:1);
  if(!warm&&process.env.RH_DETAIL_BEFORE!=='1') expect(await page.evaluate(()=>localStorage.getItem('rallyhub.publicDirectory.v3'))).toBeNull();
 });
}
test('Scoped detail retries one injected 429 without fetching all listings',async({page})=>{
 const {requests}=await rig(page,{flaky:true});
 await page.goto(local+'/directory/'+clubSlug);
 await expect(page.getByRole('heading',{name:'Network fixture club',exact:true})).toBeVisible({timeout:15000});
 const counts=line('scoped-detail-429',requests);
 expect(counts[detail]).toBe(2);
 expect(counts[directory]||0).toBe(0);
});
test('Scoped detail never switches a private preview to a public endpoint',async({page})=>{
 const {requests}=await rig(page,{mode:'admin'});
 await page.addInitScript(()=>localStorage.setItem('base44_access_token','synthetic-offline-only'));
 await page.goto(local+'/directory/preview-fixture?preview=1');
 await expect(page.getByRole('heading',{name:'Synthetic private preview',exact:true})).toBeVisible({timeout:15000});
 const counts=line('scoped-detail-private-preview',requests);
 expect(counts['directoryListingProfile:private_get']).toBe(1);
 expect(counts[detail]||0).toBe(0);
 expect(counts[directory]||0).toBe(0);
});
