import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeSocialLinkLab} from './social-tournival-link-lab.mjs';
let time=Date.now();
const dir=await mkdtemp(join(tmpdir(),'rh-social-'));
const storePath=join(dir,'events.json');
const lab=await makeSocialLinkLab({storePath,now:()=>time});
const browser=await chromium.launch();
const url=x=>lab.origin+x;
try{
 const invite=lab.fixture('organiser-one'), other=lab.fixture('organiser-two');
 const expires=lab.fixture('organiser-one',{ttl:30});
 const shorter=lab.fixture('organiser-one',{hostTtl:5000,playerTtl:3000});
 const [desk,handheld,wrong]=await Promise.all([
  browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'}),
  browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block'}),
  browser.newContext({serviceWorkers:'block'})
 ]);
 const offOrigin=[];
 for(const c of [desk,handheld,wrong])await c.route(/https?:\/\//,r=>{
  const u=new URL(r.request().url());if(u.origin!==lab.origin){offOrigin.push(u.origin);return r.abort();}
  return r.continue();
 });
 await desk.addCookies([{name:'lab_session',value:lab.account('organiser-one'),url:lab.origin,httpOnly:true,sameSite:'Strict'}]);
 await wrong.addCookies([{name:'lab_session',value:lab.account('organiser-two'),url:lab.origin,httpOnly:true,sameSite:'Strict'}]);
 const organiser=await desk.newPage(), player=await handheld.newPage(), denied=await wrong.newPage();
 assert.equal((await player.goto(url('/invite/'+invite.invite))).status(),401);
 assert.equal((await denied.goto(url('/invite/'+invite.invite))).status(),404);
 assert.equal((await denied.goto(url('/host/'+invite.id))).status(),404);
 assert.equal((await organiser.goto(url('/host/'+other.id))).status(),404);
 assert.equal((await player.goto(url('/play/'+invite.link))).status(),404);
 time+=40;
 assert.equal((await organiser.goto(url('/invite/'+expires.invite))).status(),404);
 await organiser.goto(url('/invite/'+shorter.invite));
 await organiser.getByRole('button',{name:'Open organiser controls'}).click();
 assert.match(await organiser.locator('main').innerText(),/Set up your event/);
 assert.equal((await player.goto(url('/play/'+shorter.link))).status(),200);
 time+=3500;
 assert.equal((await player.goto(url('/play/'+shorter.link))).status(),404);
 assert.equal((await organiser.goto(url('/host/'+shorter.id))).status(),200);
 time+=2500;
 assert.equal((await organiser.goto(url('/host/'+shorter.id))).status(),404);
 console.log('PASS: invitations, account and event isolation, expired host and player links');
 await organiser.goto(url('/invite/'+invite.invite));
 await organiser.getByRole('button',{name:'Open organiser controls'}).click();
 await organiser.getByLabel('Event name').fill('Boxing Day Practice');
 await organiser.getByRole('button',{name:'Create draw'}).click();
 await organiser.getByRole('heading',{name:'Boxing Day Practice',exact:true}).waitFor();
 const link=await organiser.getByRole('link',{name:'Open read-only player view'}).getAttribute('href');
 assert.equal(link,'/play/'+invite.link);
 await desk.grantPermissions(['clipboard-read','clipboard-write'],{origin:lab.origin});
 await organiser.getByRole('button',{name:'Copy player link'}).click();
 await organiser.getByText('Player link copied',{exact:true}).waitFor();
 assert.equal(await organiser.evaluate(()=>navigator.clipboard.readText()),url(link));
 assert.equal((await player.goto(url(link))).status(),200);
 await player.getByRole('heading',{name:'Boxing Day Practice',exact:true}).waitFor();
 for(const page of [organiser,player]){
  const logo=page.getByRole('img',{name:'RallyHub',exact:true});
  await logo.waitFor();assert.equal(await logo.evaluate(img=>img.complete&&img.naturalWidth>0),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.equal(await page.getByText('Clare Pickleball',{exact:false}).count(),0);
 }
 assert.equal(await player.getByRole('button').count(),0);
 let feed=await (await player.request.get(url(link+'/feed'))).json();
 assert.deepEqual(Object.keys(feed),['title','playing','rounds','standings','medals']);
 assert.deepEqual(Object.keys(feed.rounds[0].courts[0]),['court','teams','score']);
 assert.ok(!JSON.stringify(feed).includes(invite.id)&&!JSON.stringify(feed).includes('organiser-one'));
 assert.equal((await player.request.post(url(link+'/feed'),{headers:{origin:lab.origin},data:{a:11,b:6}})).status(),405);
 assert.equal((await player.request.post(url('/host/'+invite.id+'/start'),{headers:{origin:lab.origin},data:{minutes:10,revision:1}})).status(),401);
 assert.equal((await wrong.request.post(url('/host/'+invite.id+'/start'),{headers:{origin:lab.origin},data:{minutes:10,revision:1}})).status(),404);
 assert.equal((await desk.request.post(url('/host/'+invite.id+'/start'),{headers:{origin:lab.origin},data:{minutes:10,revision:0}})).status(),409);
 assert.equal((await desk.request.post(url('/host/'+invite.id+'/start'),{headers:{origin:'https://example.invalid'},data:{minutes:10,revision:1}})).status(),403);
 console.log('PASS: independent brand screens, read-only public feed and checked organiser mutations');
 for(let i=0;i<7;i++){
  await organiser.getByRole('button',{name:'Start this wave'}).click();
  if(i===0)await player.getByText('In play',{exact:true}).waitFor();
  const as=organiser.getByLabel('Team A score'),bs=organiser.getByLabel('Team B score');
  for(let j=0;j<await as.count();j++){await as.nth(j).fill('11');await bs.nth(j).fill(String(7-j));}
  await organiser.getByRole('button',{name:'Save wave scores'}).click();
  if(i===0){await player.getByText('11–7',{exact:true}).first().waitFor();
   await organiser.reload();await organiser.getByText('11–7',{exact:true}).first().waitFor();}
 }
 for(const p of [organiser,player])await p.getByRole('heading',{name:'Medal podium'}).waitFor();
 feed=await (await player.request.get(url(link+'/feed'))).json();
 assert.equal(feed.medals.length,3); assert.equal(feed.rounds.length,7);
 const file=JSON.parse(await readFile(storePath,'utf8'));
 assert.equal(file.find(([id])=>id===invite.id)[1].state.done,true);
 assert.equal((await organiser.goto(url('/invite/'+invite.invite))).status(),404);
 lab.revoke(invite.id); assert.equal((await player.reload()).status(),404);
 assert.equal((await organiser.goto(url('/host/'+invite.id))).status(),404);
 assert.equal((await player.goto(url('/play/unknown'))).status(),404);
 assert.deepEqual(offOrigin,[]);
 console.log('PASS: seven real-engine waves, auto-refresh, reload persistence, medal display, revocation');
 await Promise.all([desk.close(),handheld.close(),wrong.close()]);
}finally{await browser.close();await lab.close();await rm(dir,{recursive:true,force:true});}
