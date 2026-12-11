import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {tournivalDetailsPatch} from '../../base44/functions/eventEditSave/tournivalDetails.ts';
const appId='6a01dc00702b7dd2a2978c28', origin='http://127.0.0.1:5198';
const name='Practice Event Journey',date='2026-12-27',venue={id:'venue-test',tenant_id:'tenant-test',club_id:'club-test',name:'Example Sports Hall',status:'active'};
const user={id:'test-host',email:'host@example.test',full_name:'Practice Host',role:'admin',approval_status:'approved',
 active_club_role:'club_admin',active_tenant_id:'tenant-test',active_club_id:'club-test',active_club_name:'Practice Club',kotc_role:'super_admin'};
const club={id:'club-test',tenant_id:'tenant-test',name:'Practice Club',slug:'practice-club',status:'active'};
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlW9qsAAAAASUVORK5CYII=';
const png=Buffer.from(image.split(',')[1],'base64');
const out={steps:[],writes:[],functions:[],messages:[]},model=new Map();
const json=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
let seq=0;
const id=()=>String(++seq).padStart(24,'0');
const record=(p,key)=>{
 const item={...(model.get(key)||{}),id:key,...p};
 model.set(key,item);return item;
};
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:950}});
page.setDefaultTimeout(11000);
page.on('pageerror',e=>out.messages.push(e.message));
await page.route('**/*',route=>{
 const u=new URL(route.request().url());
 if(u.origin===origin&&!u.pathname.startsWith('/api/'))return route.continue();
 return route.abort();
});
await page.addInitScript(()=>localStorage.setItem('base44_access_token','synthetic-test-session'));
await page.route('**/api/apps/**',async route=>{
 const req=route.request(),u=new URL(req.url()),p=u.pathname;
 if(p.includes('/public-settings/'))return json(route,{id:appId,public_settings:{}});
 if(p.includes('/analytics/'))return json(route,{});
 if(p.endsWith('/entities/User/me'))return json(route,user);
 let body={};try{body=req.postDataJSON()||{};}catch{}
 const f=/\/functions\/([^/]+)/.exec(p)?.[1];
 if(f){
   out.functions.push([f,body.action||body.mode||'',body.eventId||body.tournamentId||'']);
   if(f==='securityContext')return json(route,{success:true,context:null});
   if(f==='eventEngagement')return json(route,{success:true,items:[]});
   if(f==='secureCreditAction')return json(route,{success:true,preview_url:image,file_url:'https://files.example.test/poster.png'});
   if(f==='eventEditSave'){
    assert.ok(['draft','tournival_details'].includes(body.mode));
    const key=body.eventId||id();
    if(body.mode==='tournival_details')assert.equal(model.get(key)?.format,'Tournival');
    const patch=body.mode==='tournival_details'?tournivalDetailsPatch(body.event):body.event;
    const item=record(patch,key);
    out.writes.push({action:body.mode,id:key,format:item.format});
    return json(route,{success:true,event:item});
   }
   if(f==='legacyTournamentManager'){
    const item=model.get(body.tournamentId);
    if(body.action==='get_state')return json(route,{success:!!item,tournament:item});
    if(body.action==='tournival_registrations')return json(route,{success:true,registrations:[],capacity:20});
    if(body.action==='tournival_registration_summary')return json(route,{success:true,events:[]});
    if(body.action==='set_tournival_schedule'&&item){
      const updated=record({event_start_time:body.startTime,event_end_time:body.endTime},item.id);
      out.writes.push({action:'separate_schedule_save',id:updated.id,start:body.startTime,end:body.endTime,prior:[body.expectedStartTime,body.expectedEndTime]});
      return json(route,{success:true,startTime:body.startTime,endTime:body.endTime});
    }
   }
   if(f==='communicationsEngine'){
    if(body.action==='tournival_update_roster')return json(route,{success:true,players:[]});
    if(body.action==='tournival_audience')return json(route,{success:true,audience:[],warnings:[]});
    if(body.action==='audit_tournival_queue')return json(route,{success:true,rows:[],counts:{incomplete:0,unsafe:0}});
    if(/send|dispatch|queue|publish/i.test(body.action||''))throw Error('Live sends or writes are not part of this test');
   }
   return json(route,{success:true,items:[],rows:[],templates:[]});
 }
 const entity=/\/entities\/([^/]+)(?:\/([^/]+))?/.exec(p);
 if(entity){
  const [,kind,key]=entity;
  if(req.method()==='GET'){
   if(kind==='Club')return json(route,[club]);
   if(kind==='Venue')return json(route,[venue]);
   if(kind==='Tournament'){
    if(key)return json(route,model.get(key)||null);
    const raw=[...u.searchParams.values()].find(x=>x.startsWith('{'));
    let filter={};try{filter=JSON.parse(raw||'{}')}catch{}
    const vals=[...model.values()].filter(r=>!filter.id||r.id===filter.id);
    return json(route,vals);
   }
   return json(route,[]);
  }
  if(req.method()==='POST'&&kind==='Tournament'){
   const key=id(),item=record(body,key);
   out.writes.push({action:'tournament_create',id:key,format:item.format});
   return json(route,item);
  }
  throw Error('Unexpected mocked entity write '+kind);
 }
 return json(route,{});
});
const editor=page.locator('#event-editor-form');
const btn=n=>page.getByRole('button',{name:n,exact:true});
const heading=n=>page.getByRole('heading',{name:n,exact:true});
const see=async loc=>{await loc.waitFor({state:'visible'});return loc};
const count=async loc=>loc.count();
try{
 await page.goto(origin+'/app/tournaments');await see(heading('Tournament Control Centre'));
 await page.getByRole('button',{name:/^Tournival Group play/}).click();
 const dlg=await see(page.getByRole('dialog'));
 await dlg.getByPlaceholder('e.g. Tournival — Monday Night').fill(name);
 await dlg.locator('input[type=date]').fill(date);
 await dlg.getByPlaceholder('Choose or type a venue').fill(venue.name);
 await dlg.getByLabel('Start time',{exact:false}).fill('19:00');
 await dlg.getByLabel('End time',{exact:false}).fill('22:00');
 await dlg.getByRole('button',{name:'Create Tournival',exact:true}).click();
 await page.waitForURL(/\/app\/tournaments\/[a-f0-9]{24}/);
 const [first]=[...model.values()];
 assert.equal(first.status,'Draft');assert.equal(first.format,'Tournival');assert.equal(first.event_start_time,'19:00');assert.equal(first.event_end_time,'22:00');
 await see(heading('Tournival Host Control Centre'));
 await page.getByRole('link',{name:'Edit event details & artwork'}).click();
 await page.waitForURL('**/app/events?editEvent='+first.id);
 await see(editor.getByRole('heading',{name:'Editing: '+name}));
 assert.equal(await editor.getByLabel('Start time',{exact:true}).inputValue(),'19:00');
 assert.equal(await editor.getByLabel('End time',{exact:true}).inputValue(),'22:00');
 assert.equal(await editor.getByLabel('Club venue').inputValue(),venue.id);
 await editor.locator('input[type=file]').setInputFiles({name:'sample-poster.png',mimeType:'image/png',buffer:png});
 await see(editor.getByText('Uploaded',{exact:true}));
 assert.equal(model.size,1);
 await editor.getByRole('link',{name:'Continue to Tournival'}).click();
 await see(page.getByText('Save event details before continuing.',{exact:true}));
 assert.ok(page.url().includes('/app/events?'));
 // A published listing and a registration/payment must survive the detail save.
 record({event_publish_status:'published',event_public_visible:true,event_fee_amount:21,event_booking_enabled:false,
     tournival_player_stage:'registration',tournival_reserved_count:3},first.id);
 await editor.getByRole('button',{name:'Save event details',exact:true}).click();
 await see(editor.getByText('Event details saved ✓',{exact:true}));
 const same=model.get(first.id);
 assert.equal(model.size,1);
 assert.equal(same.event_publish_status,'published');assert.equal(same.event_public_visible,true);assert.equal(same.event_fee_amount,21);
 assert.equal(same.tournival_player_stage,'registration');assert.equal(same.tournival_reserved_count,3);
 assert.ok(same.event_image_url);assert.equal(same.event_start_time,'19:00');
 const n=out.writes.length;
 const [req]=await Promise.all([
  page.waitForRequest(r=>r.url().includes('/functions/communicationsEngine')&&r.postDataJSON()?.action==='tournival_audience'),
  editor.getByRole('link',{name:'Messages for this event',exact:true}).click()
 ]);
 assert.equal(req.postDataJSON().eventId,first.id);
 await page.getByRole('link',{name:'Back to event details',exact:true}).click();
 await see(editor.getByRole('heading',{name:'Editing: '+name}));
 assert.equal(out.writes.length,n);
 await editor.getByRole('link',{name:'Continue to Tournival'}).click();
 await see(heading('Tournival Host Control Centre'));
 assert.equal(out.writes.length,n);
 assert.ok(!out.functions.some(x=>/set_tournival_player_publishing|dispatch|send_/.test(x[1])));
 out.steps.push('Tournaments → same Events record → poster save → event-scoped communications → exact draft → Tournival setup, no stage changes');
 await page.setViewportSize({width:390,height:844});
 await page.goto(origin+'/app/events');await see(heading('Events'));
 await btn('Add a Tournival').click();
 await editor.getByLabel('Event name').fill('Events-first practice');
 await editor.getByLabel('Starts',{exact:true}).fill('2026-12-29');
 await editor.getByLabel('Start time',{exact:true}).fill('19:00');
 await editor.getByLabel('End time',{exact:true}).fill('21:00');
 await editor.getByLabel('Club venue').selectOption(venue.id);
 await editor.getByLabel('Player places').fill('16');
 await editor.getByRole('button',{name:'Save Tournival draft',exact:true}).click();
 await see(editor.getByText('Draft saved ✓',{exact:true}));
 const second=[...model.values()].find(e=>e.name==='Events-first practice');
 assert.equal(second.format,'Tournival');assert.equal(second.status,'Draft');
 assert.equal(second.event_capacity,16);assert.equal(second.event_start_time,'19:00');assert.ok(!second.event_image_url);
 await editor.getByRole('link',{name:'Continue to Tournival'}).click();
 await page.waitForURL('**/app/tournaments/'+second.id+'?setupStep=setup');
 await see(heading('Tournival Host Control Centre'));
 assert.equal(await page.getByLabel('Scheduled start').inputValue(),'19:00');
 out.steps.push('Events-first → private Tournival draft with no poster → same scoped setup on mobile');
 await page.goto(origin+'/app/events');await see(heading('Events'));
 await btn('Add an event +').click();
 await editor.getByLabel('Event name').fill('Existing general event path');
 await editor.getByLabel('Starts',{exact:true}).fill('2026-12-30');
 await editor.getByLabel('Registration method').selectOption('none');
 await editor.getByRole('button',{name:'Save draft',exact:true}).click();
 await see(editor.getByText('Draft saved ✓',{exact:true}));
 const third=[...model.values()].find(e=>e.name==='Existing general event path');
 assert.equal(third.format,'Event');assert.equal(await editor.getByRole('link',{name:'Continue to Tournival'}).count(),0);
 out.steps.push('Normal Events still saves a general event without a competition link');
 console.log(JSON.stringify({ok:true,steps:out.steps,writes:out.writes},null,2));
}catch(e){
 console.log(JSON.stringify({ok:false,error:String(e),url:page.url(),steps:out.steps,writes:out.writes,functions:out.functions.slice(-12),messages:out.messages,excerpt:(await page.locator('body').innerText()).slice(0,4200)},null,2));
 await page.screenshot({path:'/tmp/rh-bridge-dec11/stopped.png',fullPage:false}).catch(()=>{});
 process.exitCode=1;
}
await browser.close();

