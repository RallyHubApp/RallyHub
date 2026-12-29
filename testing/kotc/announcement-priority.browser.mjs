import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const origin='http://127.0.0.1:4179';
const cases=[{name:'native mobile priority',native:true,width:360},{name:'short media fallback mobile',native:false,width:412}];
try{
 for(const c of cases){
  const ctx=await browser.newContext({...devices['Galaxy S9+'],viewport:{width:c.width,height:800},serviceWorkers:'block'}),page=await ctx.newPage(),errors=[],external=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',route=>{if(route.request().url().startsWith(origin)||route.request().url().startsWith('blob:'))return route.continue();external.push(route.request().url().split('?')[0]);return route.abort()});
  await page.addInitScript(({native})=>{
   const log=window.__kotcAudioLog={speech:[],media:[],types:[],cancel:0};
   let session='auto';
   Object.defineProperty(navigator,'audioSession',{configurable:true,value:native?{get type(){return session},set type(v){session=v;log.types.push(v)}}:undefined});
   const originalAudio=window.Audio;
   window.Audio=function(url){const el=new originalAudio(url);el.play=()=>{log.media.push('play');return Promise.resolve()};el.pause=()=>{log.media.push('stop')};return el};
   Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices:()=>[{name:'Test Hazel',lang:'en-IE',voiceURI:'test-hazel',localService:true}],addEventListener(){},removeEventListener(){},resume(){},cancel(){log.cancel++},speak(u){log.speech.push(u.text);u.onstart?.({});setTimeout(()=>u.onend?.({}),150)}}});
   window.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
  },{native:c.native});
  await page.goto(origin+'/kotc-audio-rehearsal');
  await page.getByRole('heading',{name:'King of the Court'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  const toggle=page.getByTestId('kotc-announcement-priority');
  assert.equal(await toggle.isChecked(),false);
  await toggle.check();await page.reload();assert.equal(await toggle.isChecked(),true);
  await page.getByRole('button',{name:'Test Full Announcement'}).click();
  await page.getByRole('status').filter({hasText:'Test finished.'}).waitFor({timeout:18000});
  let log=await page.evaluate(()=>window.__kotcAudioLog);
  assert.deepEqual(log.speech,['5','4','3','2','1','Hand in your scores.']);
  assert.equal(log.media.filter(x=>x==='play').length,2);
  assert.equal(log.media.filter(x=>x==='stop').length,2);
  if(c.native)assert.deepEqual(log.types,['transient','auto']);else assert.deepEqual(log.types,[]);
  assert.equal(await page.getByTestId('kotc-timer-value').innerText(),'00:10');
  // Exercise the real RoundTimer shortened practice entry, not only test button.
  await page.getByTestId('kotc-timer-start').click();
  await page.waitForFunction(()=>document.querySelector('[data-testid="kotc-timer-value"]')?.textContent==='00:00',{},{timeout:20000});
  await page.waitForTimeout(4000);
  log=await page.evaluate(()=>window.__kotcAudioLog);
  assert.deepEqual(log.speech.slice(-6),['5','4','3','2','1','Hand in your scores.']);
  if(c.native)assert.equal(log.types.at(-1),'auto');
  assert.equal(await page.getByTestId('kotc-timer-value').innerText(),'00:00');
  await page.getByTestId('kotc-timer-reset').click();
  assert.equal(await page.getByTestId('kotc-timer-value').innerText(),'00:10');
  await toggle.uncheck();await page.reload();assert.equal(await toggle.isChecked(),false);
  assert.deepEqual(errors,[]);
  // No backend, member, or provider call from this branch-only preview.
  assert.deepEqual(external.filter(u=>u!=='https://fonts.googleapis.com/css2'),[]);
  console.log('PASS',c.name,'360/412 viewport, retained setting, explicit test, actual countdown, release, reset, no backend network');
  await ctx.close();
 }
}finally{await browser.close()}
