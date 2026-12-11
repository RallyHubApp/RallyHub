import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {fixture,EVENT} from './api.test.mjs';
import {DEMO_NAMES} from '../../src/lib/socialTournivalExperience.mjs';
import {readFile} from 'node:fs/promises';
import {RALLYHUB_BRAND} from '../../src/lib/rallyhubBrand.js';

test('host and anonymous player UI share authorised scores in independent browser contexts',async()=>{
 const {handle,rows}=fixture();
 const assets=await build({stdin:{sourcefile:'hosted-smoke.jsx',resolveDir:process.cwd(),
  contents:[
   "import React from 'react'; import {createRoot} from 'react-dom/client';",
   "import {SocialPilotPlayer,SocialPilotHost} from './pilots/social-tournival/HostedPilot.jsx';",
   "const as=sessionStorage.getItem('pilot-test-auth');",
   "const base44={functions:{invoke:async(_page,body)=>{const r=await fetch('/api/socialPilot',{method:'POST',headers:{'content-type':'application/json',...(as?{authorization:as}:{})},body:JSON.stringify(body)}); const data=await r.json();if(!r.ok)throw Object.assign(Error(data.error),{response:{status:r.status,data}});return {data};}}};",
   "const path=location.pathname;",
   "createRoot(document.getElementById('root')).render(path.endsWith('/player')?<SocialPilotPlayer base44={base44}/>:<SocialPilotHost base44={base44} event={path.split('/').at(-1)} onSignIn={()=>{}}/>);"
  ].join('\n'),loader:'jsx'},write:false,bundle:true,platform:'browser',format:'esm',logLevel:'warning'});
 const html='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module" src="/bundle.js"></script>';
 const logo=await readFile('public'+RALLYHUB_BRAND.primary);
 const server=createServer(async(req,res)=>{
  if(req.url==='/bundle.js'){res.writeHead(200,{'content-type':'text/javascript'});res.end(assets.outputFiles[0].text);return;}
  if(req.url===RALLYHUB_BRAND.primary){res.writeHead(200,{'content-type':'image/png'});res.end(logo);return;}
  if(req.url==='/api/socialPilot'&&req.method==='POST'){
   const body=[];for await(const chunk of req)body.push(chunk);
   const answer=await handle(new Request('https://localhost/api/socialPilot',{method:'POST',body:Buffer.concat(body),headers:req.headers}));
   res.writeHead(answer.status,Object.fromEntries(answer.headers));res.end(await answer.text());return;
  }
  res.writeHead(200,{'content-type':'text/html'});res.end(html);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch();
  const host=await browser.newContext(),player=await browser.newContext({viewport:{width:390,height:844}});
  await host.addInitScript(()=>sessionStorage.setItem('pilot-test-auth','host-auth'));
  const opened=await host.newPage(),publicPage=await player.newPage();
  const errors=[];const outside=[];
  for(const p of [opened,publicPage]){
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.continue();outside.push(r.request().url());return r.abort();});
  }
  const route=origin+'/social/host/'+EVENT;
  await publicPage.goto(route);
  await publicPage.getByRole('button',{name:'Sign in to RallyHub'}).waitFor();
  await opened.goto(route);
  await opened.getByLabel('Guest names, one per line').fill(DEMO_NAMES.join('\n'));
  await opened.getByRole('button',{name:'Create the draw'}).click();
  await opened.getByRole('button',{name:'Generate new player link'}).click();
  const link=opened.getByRole('link',{name:'Open player view'});
  await link.waitFor();
  await publicPage.goto(await link.getAttribute('href'));
  await publicPage.getByRole('heading',{name:'Fixtures and scores'}).waitFor();
  assert.equal(await publicPage.getByRole('button',{name:'Save wave scores'}).count(),0);
  assert.equal(await opened.getByRole('button',{name:'Simulate this wave'}).count(),0);
  await opened.getByRole('button',{name:'Start this wave'}).click();
  for(const court of ['court-1','court-2']){
   const p=opened.getByTestId(court);await p.getByLabel('Team A score').fill('8');await p.getByLabel('Team B score').fill('4');
  }
  await opened.getByRole('button',{name:'Save wave scores'}).click();
  await opened.getByRole('heading',{name:'Qualification 2',exact:true}).waitFor();
  await publicPage.getByText('8–4',{exact:true}).first().waitFor({timeout:8000});
  await opened.reload();
  await opened.getByRole('heading',{name:'Qualification 2',exact:true}).waitFor();
  rows[0].revoked=true;
  await publicPage.reload();
  await publicPage.getByRole('alert').getByText('This player link is unavailable.').waitFor();
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 }finally{
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
 }
});
