import {makeMonitor} from '../base44/functions/socialTournivalAdminMonitor/core.mjs';
import {DEFAULT_SOCIAL} from '../src/lib/socialTournivalExperience.mjs';
import {test,expect} from '@playwright/test';
import ExcelJS from 'exceljs';
import {makeSocialTrialFixture,owner,allowed,stranger} from '../tests/fixtures/nativeSocialTrials.mjs';
const origin='http://127.0.0.1:5189';
const prepare=async (context,role,fixture,net,artwork=true)=>{
 await context.addInitScript(role=>window.localStorage.setItem('test-trial-account',role),role);
 await context.route(/^https?:\/\//,async route=>{
  const url=new URL(route.request().url());
  if(url.pathname.endsWith('_rallyhub-social-pickleball-medals.png')){
   if(!artwork)return route.abort();
   return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect width="300" height="100" fill="#cca155"/></svg>'});
  }
  if(url.origin!==origin){
   if(url.host==='fonts.googleapis.com')return route.fulfill({contentType:'text/css',body:''});
   net.push(url.origin);return route.abort();
  }
  if(url.pathname==='/__social_native_fixture'){
   const account=route.request().headers()['x-local-fixture-user'];
   const user=({owner,allowed,stranger,none:null})[account];
   const r=await fixture.handle({user,body:route.request().postDataJSON()});
   return route.fulfill({status:r.status,json:r.body});
  }
  if(url.pathname.startsWith('/social-tournival')){
   const response=await route.fetch({url:origin+'/e2e/socialTournivalNativeHarness.html'});
   return route.fulfill({response});
  }
  return route.continue();
 });
};

async function unseededDraw(page){
 await page.getByRole('button',{name:'Continue to Seed Order',exact:true}).click();
 await page.getByRole('button',{name:'Continue without seeds',exact:true}).click();
}

test('one visible admin copy link serves approved hosts without creating a rehearsal or event',async({browser,page,context})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 await page.setViewportSize({width:360,height:800});
 await page.goto('/social-tournival');
 const share=page.getByRole('region',{name:'Share the host link',exact:true});
 const copy=share.getByRole('button',{name:'Copy host link',exact:true});
 await expect(copy).toBeInViewport();
 await copy.click();
 await expect(share.getByRole('status')).toHaveText('Host link copied. Nothing was sent.');
 const link=await page.evaluate(()=>navigator.clipboard.readText());
 expect(link).toBe('https://rallyhub.ie/social-tournival');
 expect(f.rows.size).toBe(0);
 const hc=await browser.newContext(),nc=await browser.newContext();
 try{
  expect((await f.handle({user:owner,body:{action:'host_approval',email:allowed.email,decision:'approved'}})).status).toBe(200);
  await prepare(hc,'allowed',f,net);await prepare(nc,'stranger',f,net);
  const approved=await hc.newPage(),unapproved=await nc.newPage();
  const path=new URL(link).pathname;
  await approved.goto(path);await unapproved.goto(path);
  await expect(approved.getByRole('heading',{name:'My Social Tournaments',exact:true})).toBeVisible();
  await expect(approved.getByRole('button',{name:'Create draft',exact:true})).toBeVisible();
  await expect(approved.getByRole('button',{name:'Start private rehearsal',exact:true})).toHaveCount(0);
  await expect(unapproved.getByText(/Social Host approval is required/)).toBeVisible();
  await expect(unapproved.getByRole('button',{name:'Create draft',exact:true})).toHaveCount(0);
  expect(f.rows.size).toBe(0);
 }finally{await hc.close();await nc.close();}
});

test('seeded draw follows Setup and persisted Seed Order on mobile',async({page,context})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:360,height:800});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await expect(page.getByRole('button',{name:'Create the draw',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Continue to Seed Order',exact:true}).click();
 const seed=page.getByRole('textbox',{name:'Seed number for Sam',exact:true});
 await expect(seed).toHaveValue('10');
 for(const width of [320,360,393,800,1440]){
  await page.setViewportSize({width,height:800});
  const rows=page.getByTestId('seed-order-list').locator('[data-rfd-draggable-id]');
  await expect(rows).toHaveCount(10);
  const alignment=await rows.evaluateAll(elements=>elements.map(row=>{
   const name=row.querySelector('p'),controls=[...row.querySelectorAll('button,input')];
   const box=row.getBoundingClientRect();
   const center=e=>{const b=e.getBoundingClientRect();return b.top+b.height/2;};
   return controls.length===3&&box.right<=innerWidth+1&&controls.every(el=>{
    const b=el.getBoundingClientRect();
    return Math.abs(center(el)-center(name))<=6&&b.right<=box.right&&b.height>=44;
   });
  }));
  expect(alignment,'aligned seed rows at '+width+'px').toEqual(Array(10).fill(true));
 }
 await page.setViewportSize({width:360,height:800});

 await expect(page.getByRole('heading',{name:'Qualification draw',exact:true})).toHaveCount(0);
 expect([...f.rows.values()][0].state_json).toBe('');
 await seed.fill('1');
 await page.getByRole('button',{name:'Save seed order',exact:true}).click();
 const blend=page.getByRole('button',{name:'75% original seeds · 25% standings',exact:true});
 await blend.click();
 await expect(blend).toHaveAttribute('aria-pressed','true');
 expect([...f.rows.values()][0].state_json).toBe('');
 await page.reload();
 await expect(seed).toHaveValue('1');
 await expect(blend).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'Create the draw',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Qualification draw',exact:true})).toBeVisible();
 const state=JSON.parse([...f.rows.values()][0].state_json);
 expect(state.guests[state.originalSeedOrder[0]]).toBe('Sam');
 expect(state.settings.seedMode).toBe('blend');
 expect(state.waves).toHaveLength(5);
 expect(net).toEqual([]);
});

test('downloaded Excel roster template imports full display names to Seed Order',async({page,context})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:360,height:800});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await page.getByText('Host help',{exact:true}).click();
 await expect(page.getByText('Import names from Excel:',{exact:true})).toBeVisible();
 await page.getByText('Host help',{exact:true}).click();
 const down=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download Excel template',exact:true}).click();
 const download=await down;
 expect(download.suggestedFilename()).toBe('Social-Tournival-Players.xlsx');
 const book=new ExcelJS.Workbook();
 await book.xlsx.readFile(await download.path());
 const sheet=book.worksheets[0];
 expect(sheet.getCell('A1').text).toBe('Name');
 expect(sheet.rowCount).toBe(1);
 expect(book.worksheets[1].name).toBe('Instructions');
 const names=['Alex Murphy','Bríd O’Connell','Casey Ryan','Dara Walsh','Ellis Kelly','Frankie Byrne','Jamie Smith','Morgan Lee','Riley Doyle','Sam Burke'];
 names.forEach((name,i)=>{sheet.getCell('A'+(i+2)).value=name;sheet.getCell('B'+(i+2)).value='Not a player';});
 const upload=page.getByLabel('Load names from Excel (.xlsx)',{exact:true});
 const roster=page.getByRole('textbox',{name:'Player names, one per line',exact:true});
 const buffer=Buffer.from(await book.xlsx.writeBuffer());
 await upload.setInputFiles({name:'players.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer});
 await expect(roster).toHaveValue(names.join('\n'));
 await upload.setInputFiles({name:'legacy.xls',mimeType:'application/vnd.ms-excel',buffer});
 await expect(page.getByText(/Use an .xlsx file/)).toBeVisible();
 await expect(roster).toHaveValue(names.join('\n'));
 await page.getByRole('button',{name:'Continue to Seed Order',exact:true}).click();
 await expect(page.getByRole('textbox',{name:'Seed number for Bríd O’Connell',exact:true})).toHaveValue('2');
 await expect(page.getByRole('textbox',{name:'Seed number for Sam Burke',exact:true})).toHaveValue('10');
 expect([...f.rows.values()][0].state_json).toBe('');
 expect(net).toEqual([]);
});

test('phone host can copy the private rehearsal player link without publishing',async({page,context,browser})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 await page.setViewportSize({width:360,height:800});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await unseededDraw(page);
 await expect(page.getByRole("heading",{name:"Qualification draw",exact:true})).toBeVisible();
 await page.goto(page.url());
 const links=page.getByRole('region',{name:'Rehearsal player link',exact:true});
 const copy=links.getByRole('button',{name:'Copy player link',exact:true});
 await expect(copy).toBeInViewport();
 const before=JSON.stringify([...f.rows.values()]);
 const href=await links.getByRole('link',{name:'Open player preview',exact:true}).getAttribute('href');
 await copy.click();
 await expect(links.getByRole('status')).toHaveText('Rehearsal player link copied.');
 const copied=await page.evaluate(()=>navigator.clipboard.readText());
 expect(copied).toBe(new URL(href,origin).href);
 expect(JSON.stringify([...f.rows.values()])).toBe(before);
 await page.goto(copied);
 await expect(page.getByRole('combobox',{name:'Choose your name'})).toBeVisible();
 const guest=await browser.newContext();
 try{
  await prepare(guest,'none',f,net);
  const viewer=await guest.newPage();await viewer.goto(copied);
  await expect(viewer.getByRole('alert')).toBeVisible();
  await expect(viewer.getByRole('combobox',{name:'Choose your name'})).toHaveCount(0);
 }finally{await guest.close();}
});

test('RallyHub Social Tournival admin and player views share all five waves, medals, and a clean scoped handoff',async ({page,context,browser})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:390,height:900});
 await page.goto('/social-tournival');
 await expect(page.getByAltText('RallyHub logo',{exact:true})).toBeVisible();
 await expect(page.getByAltText('Clare Pickleball logo',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 const earlyHelp=page.getByText('Host help',{exact:true});
 await expect(earlyHelp).toBeInViewport();
 await earlyHelp.click();
 await expect(page.getByText('Set up the event:',{exact:true})).toBeVisible();
 await expect(page.getByText('Yellow rehearsal.',{exact:true})).toBeVisible();
 await earlyHelp.click();
 const forecast=async()=>{
  await expect(page.getByText('92 minutes total · finish around 15:32',{exact:true})).toBeVisible();
  await expect(page.getByText('50 min qualifying (5 waves) · 10 min semi-final (1 wave) · 10 min gold final + bronze (1 wave)',{exact:true})).toBeVisible();
  await expect(page.getByText('10 min setup + 12 min score entry and changeovers (2 min × 6 gaps).',{exact:true})).toBeVisible();
  await expect(page.getByText('10 min per timed qualifying wave · 10 min per timed early knockout wave · 10 min per timed final/medal wave · estimate only',{exact:true})).toBeVisible();
  await expect(page.getByText('4 qualifying games per player · 5 qualifying waves + 2 knockout waves',{exact:true})).toBeVisible();
  await expect(page.getByText('Estimated to fit the booking, with 28 min spare.',{exact:true})).toBeVisible();
 };
 await forecast();
 await unseededDraw(page);
 await expect(page.getByRole('heading',{name:'Qualification draw',exact:true})).toBeVisible();
 const savedDraw=JSON.stringify([...f.rows.values()]);
 await page.getByRole('button',{name:'Event Setup',exact:true}).click();
 await forecast();
 expect(JSON.stringify([...f.rows.values()])).toBe(savedDraw);
 const before=JSON.parse([...f.rows.values()][0].state_json);
 await page.getByText('Planning assumptions',{exact:true}).click();
 await page.getByLabel('Timed semi-final / quarter-final wave (minutes)').fill('8');
 await page.getByLabel('Timed final / medal wave (minutes)').fill('12');
 await page.getByRole('button',{name:'Save timing only',exact:true}).click();
 await expect(page.getByText('Timing saved. The draw is unchanged.',{exact:true})).toBeVisible();
 const after=JSON.parse([...f.rows.values()][0].state_json);
 expect({...after,settings:before.settings}).toEqual(before);
 expect(after.settings).toMatchObject({minutes:10,semiMinutes:8,finalMinutes:12});
 await page.getByRole('button',{name:'Draw',exact:true}).click();
 for(let n=1;n<=5;n++)await expect(page.getByRole('button',{name:new RegExp('^Qualification '+n+'(?: · Up next)?$')})).toBeVisible();
 await expect(page.getByText(/^8 on court · 2 sitting out:/)).toBeVisible();
 await expect(page.getByText('Semi-finals · 2 matches · pairs to be decided')).toBeVisible();
 const a=page.getByTestId('social-draw-slot-0:0'), b=page.getByTestId('social-draw-slot-1:0');
 const swappedName=await b.innerText();
 await a.click();await b.click();
 await page.getByRole('button',{name:'Save draw changes',exact:true}).click();
 await expect(a).toContainText(swappedName.split('\n')[0]);
 await page.getByRole('button',{name:'Continue to live scoring',exact:true}).click();

 await expect(page.getByRole('heading',{name:'Qualification 1',exact:true})).toBeVisible();
 await page.getByText('Host help',{exact:true}).click();
 await expect(page.getByText('Yellow rehearsal.',{exact:true})).toBeVisible();
 await expect(page.getByText(/If it was tied at the whistle/)).toBeVisible();
 await expect(page.getByText(/If play must stop/)).toBeVisible();
 await expect(page.getByText('Save the score on each court:',{exact:true})).toBeVisible();
 await page.getByText('Host help',{exact:true}).click();
 const privateHost=page.url();
 const preview=await Promise.all([context.waitForEvent('page'),page.getByRole('link',{name:'Open player preview',exact:true}).click()]).then(a=>a[0]);
 await expect(preview.getByAltText('RallyHub logo',{exact:true})).toBeVisible();
 await expect(preview.getByAltText('Clare Pickleball logo',{exact:true})).toHaveCount(0);
 await expect(preview.getByRole('combobox',{name:'Choose your name'})).toBeVisible();
 await expect(preview.getByText('Host help',{exact:true})).toHaveCount(0);
 for(let i=0;i<7;i++){
  if(i===5){
   await expect(page.getByRole('heading',{name:'Semi-finals',exact:true})).toBeVisible();
   await expect(page.getByRole('region',{name:'Live scoring'}).getByText(/^8 on court · 2 sitting out:/)).toBeVisible();
  }
  if(i===6)await expect(page.getByRole('heading',{name:'Gold final and bronze playoff',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Start this wave',exact:true}).click();
  f.advance(10*60*1000);
  for(const c of [1,2]){
   await page.getByRole('textbox',{name:'Court '+c+' Team A score',exact:true}).fill('11');
   await page.getByRole('textbox',{name:'Court '+c+' Team B score',exact:true}).fill(i===0?'11':'7');
   if(i===0)await page.getByTestId('trial-court-'+c).getByLabel('Serving at the whistle').selectOption('B');
  }
  await expect(page.getByRole('button',{name:'Next: confirm wave'})).toBeDisabled();
  await page.getByRole('button',{name:'Save score for Court 1',exact:true}).click();
  await expect(page.getByText(/^Court 1 saved:/)).toBeVisible();
  await expect(page.getByRole('textbox',{name:'Court 2 Team A score',exact:true})).toHaveValue('11');
  await expect(page.getByRole('button',{name:'Next: confirm wave'})).toBeDisabled();
  await page.getByRole('button',{name:'Save score for Court 2',exact:true}).click();
  await expect(page.getByText(/^Court 2 saved:/)).toBeVisible();
  await page.getByRole('button',{name:'Next: confirm wave'}).click();
  if(i===4){
   await expect(page.getByRole('heading',{name:'Review knockout draft'})).toBeVisible();
   const x=page.getByTestId('social-knockout-slot-0:0'), y=page.getByTestId('social-knockout-slot-1:0');
   await x.click();await y.click();
   await page.getByRole('button',{name:'Save & publish knockouts'}).click();
  }
  if(i<6)await expect(page.getByRole('button',{name:'Start this wave',exact:true})).toBeVisible();
 }
 await expect(page.getByTestId('tournival-podium')).toBeVisible();
 await expect(preview.getByTestId('tournival-podium')).toBeVisible({timeout:18000});
 for(const screen of [page,preview]){
  const medals=screen.getByTestId('tournival-podium');
  await expect(medals.locator('img')).toHaveCount(0);
  for(const rank of [1,2,3]){
   const art=medals.locator('[data-medal-art-rank="'+rank+'"]');
   await expect(art).toHaveCount(2);
   await expect(art.first()).toHaveCSS('background-position-x',([0,50,100][rank-1])+'%');
   await expect(art.first()).toHaveCSS('background-size','300% 100%');
   await expect(art.first()).toHaveCSS('background-image',/_rallyhub-social-pickleball-medals\.png/);
  }
  await expect(medals).not.toContainText('Clare Pickleball');
 }
 const medalMatches=screen=>screen.getByRole('heading',{name:'Medal match results',exact:true}).locator('..');
 await expect(medalMatches(page)).toBeVisible();
 await expect(medalMatches(preview)).toBeVisible();
 await expect(medalMatches(page).getByText('WINNERS',{exact:true})).toHaveCount(2);
 expect(await medalMatches(page).innerText()).toBe(await medalMatches(preview).innerText());
 for(const rank of [1,2,3]){
  const selector='[data-podium-rank="'+rank+'"]';
  expect(await page.getByTestId('tournival-podium').locator(selector).innerText())
   .toBe(await preview.getByTestId('tournival-podium').locator(selector).innerText());
 }
 await preview.getByRole('button',{name:'Results',exact:true}).click();
 await expect(preview.getByText('All waves and court assignments',{exact:true})).toHaveCount(0);
 const endSnapshot=JSON.stringify([...f.rows.values()]);
 await page.getByRole('button',{name:'Draw',exact:true}).click();
 await page.getByRole('button',{name:'Results',exact:true}).click();
 await expect(medalMatches(page)).toBeVisible();
 expect(JSON.stringify([...f.rows.values()])).toBe(endSnapshot);
 page.on('dialog',dialog=>dialog.accept());
 await page.getByRole('textbox',{name:'Guest’s RallyHub email',exact:true}).fill('host@example.invalid');
 await page.getByRole('button',{name:'Create event-only host link',exact:true}).click();
 const guestHref=await page.getByRole('link',{name:'Open guest event as Super Admin',exact:true}).getAttribute('href');
 await expect(page.getByRole('button',{name:'Copy host link',exact:true})).toBeVisible();
 await page.reload();
 await expect(page.getByRole('link',{name:'Open guest event as Super Admin',exact:true})).toHaveAttribute('href',guestHref);
 const guestContext=await browser.newContext();
 await prepare(guestContext,'allowed',f,net);
 const guest=await guestContext.newPage();
 await guest.goto(guestHref);
 await expect(guest.getByRole('textbox',{name:'Player names, one per line'})).toHaveValue('');
 await expect(guest.getByText('Host access is limited to this event.',{exact:true})).toBeVisible();
 await expect(guest.getByRole('button',{name:'Create event-only host link'})).toHaveCount(0);
 await guest.getByRole('textbox',{name:'Player names, one per line'}).fill(Array.from({length:10},(_,i)=>'Guest '+(i+1)).join('\n'));
 await unseededDraw(guest);
 await guest.getByText('Host help',{exact:true}).click();
 await expect(guest.getByText('Live competition.',{exact:true})).toBeVisible();
 await guest.getByRole('button',{name:'Generate player link',exact:true}).click();
 await expect(guest.getByRole('button',{name:'Copy player link',exact:true})).toBeVisible();
 await guest.reload();
 await expect(guest.getByText('The original link was not saved on this screen.',{exact:false})).toBeVisible();
 await expect(guest.getByRole('button',{name:'Generate player link',exact:true})).toHaveCount(0);
 const replace=guest.getByRole('button',{name:'Replace player link',exact:true});
 guest.once('dialog',d=>d.dismiss());await replace.click();
 await expect(guest.getByRole('button',{name:'Copy player link',exact:true})).toHaveCount(0);
 const issuedReplacement=guest.waitForResponse(r=>r.url().endsWith('/__social_native_fixture')&&r.request().postDataJSON().action==='issue_player');
 guest.once('dialog',d=>d.accept());await replace.click();
 await expect(guest.getByRole('button',{name:'Copy player link',exact:true})).toBeVisible();
 const {playerToken}=await (await issuedReplacement).json();
 const publicContext=await browser.newContext();
 await prepare(publicContext,'none',f,net);
 const publicPlayer=await publicContext.newPage();
 await publicPlayer.goto(origin+'/social-tournival/player/shared#'+playerToken);
 const nav=screen=>screen.getByTestId('sporting-host-mobile-tabs');
 for(const screen of [guest,publicPlayer]){
  await expect(screen.getByAltText('RallyHub logo',{exact:true})).toHaveAttribute('src','/assets/brand/master-review/rallyhub-master-01-horizontal.png');
  await expect(screen.getByAltText('Clare Pickleball logo',{exact:true})).toHaveCount(0);
  await expect(nav(screen)).toHaveCSS('background-color','rgb(7, 24, 76)');
  await expect(nav(screen).locator('[aria-current="page"]')).toHaveCSS('box-shadow','rgb(7, 142, 72) 0px -4px 0px 0px inset');
 }
 const fixture=publicPlayer.getByText('All waves and court assignments',{exact:true}).locator('..');
 await expect(fixture).toHaveAttribute('open','');
 const waveOne=fixture.getByRole('region',{name:'Qualification 1',exact:true});
 const courtOne=waveOne.getByRole('article',{name:'Court 1 · Round 1',exact:true});
 const courtTwo=waveOne.getByRole('article',{name:'Court 2 · Round 1',exact:true});
 await expect(courtOne).toBeVisible();
 await expect(courtTwo).toBeVisible();
 await expect(courtOne).toContainText('Team A');
 await expect(courtTwo).toContainText('Team B');
 await expect(waveOne.getByText(/^8 on court · 2 sitting out:/)).toBeVisible();
 await expect(waveOne.getByRole('textbox')).toHaveCount(0);
 await publicPlayer.setViewportSize({width:390,height:900});
 const narrow1=await courtOne.boundingBox(), narrow2=await courtTwo.boundingBox();
 expect(narrow2.y).toBeGreaterThanOrEqual(narrow1.y+narrow1.height);
 const rehearsalWaveOne=preview.getByRole('region',{name:'Qualification 1',exact:true});
 await preview.getByRole('button',{name:'Fixtures',exact:true}).click();
 await expect(rehearsalWaveOne.getByRole('article',{name:'Court 1 · Round 1',exact:true})).toContainText('Confirmed');
 const standings=screen=>screen.getByRole('region',{name:'Qualification standings',exact:true});
 for(const screen of [page,preview,publicPlayer]){
  await screen.getByRole('button',{name:'Standings',exact:true}).click();
  await expect(standings(screen).getByRole('row')).toHaveCount(11);
  await expect(standings(screen).getByRole('columnheader',{name:'Played',exact:true})).toBeVisible();
  expect(await standings(screen).evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(await standings(screen).evaluate(el=>el.clientWidth));
 }
 expect(await standings(page).getByRole('table').innerText()).toBe(await standings(preview).getByRole('table').innerText());
 await expect(standings(publicPlayer).getByText('Waiting for the first confirmed scores.')).toBeVisible();
 await preview.getByRole('button',{name:'Results',exact:true}).click();
 await publicPlayer.getByRole('button',{name:'Fixtures',exact:true}).click();

 await expect(publicPlayer.getByRole('combobox',{name:'Choose your name'})).toHaveCount(0);
 await expect(publicPlayer.getByRole('button',{name:'Start this wave',exact:true})).toHaveCount(0);
 await expect(publicPlayer.getByRole('link',{name:/sign in|log in/i})).toHaveCount(0);
 await expect(preview.getByRole('combobox',{name:'Choose your name'})).toBeVisible();
 await expect(preview.getByRole('button',{name:'My matches',exact:true})).toBeVisible();
 const invalid=await publicContext.newPage();
 await invalid.goto(origin+'/social-tournival/player/shared#'+'0'.repeat(48));
 await expect(invalid.getByRole('alert')).toContainText('not available');
 await expect(invalid.getByText('All waves and court assignments',{exact:true})).toHaveCount(0);
 await guest.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 const saveGuestWave=async()=>{
  await guest.getByRole('button',{name:'Start this wave',exact:true}).click();
  f.advance(10*60*1000);
  for(const [court,a,b] of [[1,'12','8'],[2,'9','6']]){
   await guest.getByRole('textbox',{name:'Court '+court+' Team A score',exact:true}).fill(a);
   await guest.getByRole('textbox',{name:'Court '+court+' Team B score',exact:true}).fill(b);
   await guest.getByRole('button',{name:'Save score for Court '+court,exact:true}).click();
   await expect(guest.getByText(new RegExp('^Court '+court+' saved:'))).toBeVisible();
  }
  await guest.getByRole('button',{name:'Next: confirm wave',exact:true}).click();
 };
 await saveGuestWave();
 await publicPlayer.getByRole('button',{name:'Results',exact:true}).click();
 const results=publicPlayer.getByRole('heading',{name:'Tournament results',exact:true});
 await expect(results).toBeVisible();
 await expect(publicPlayer.getByRole('button',{name:'My matches',exact:true})).toHaveCount(0);
 await expect(publicPlayer.getByText('12–8',{exact:true})).toBeVisible();
 await expect(publicPlayer.getByText('9–6',{exact:true})).toBeVisible();
 guest.once('dialog',d=>d.accept());
 await guest.getByRole('button',{name:'End qualification & review knockouts'}).click();
 await guest.getByRole('button',{name:'Save & publish knockouts'}).click();
 await saveGuestWave();await saveGuestWave();
 const publicMedals=publicPlayer.getByTestId('tournival-podium');
 await expect(publicMedals).toBeVisible({timeout:18000});
 await expect(publicMedals.locator('[data-medal-art-rank="3"]').first()).toHaveCSS('background-image',/_rallyhub-social-pickleball-medals\.png/);
 await expect(publicPlayer.getByRole('button',{name:'My matches',exact:true})).toHaveCount(0);
 await expect(guest.getByTestId('tournival-podium')).toBeVisible();
 await expect(guest.getByTestId('tournival-podium').locator('[data-medal-art-rank="3"]').first()).toHaveCSS('background-image',/_rallyhub-social-pickleball-medals\.png/);
 await publicContext.close();
 await guest.goto(privateHost);
 await expect(guest.getByRole('alert')).toContainText('not available');
 const outsider=await browser.newContext();await prepare(outsider,'stranger',f,net);
 const wrong=await outsider.newPage();await wrong.goto(guestHref);await expect(wrong.getByRole('alert')).toContainText('not available');
 expect(net).toEqual([]);
 await outsider.close();await guestContext.close();
});

test('the starting host schedules three beeps, Start round, then the countdown and scores cue',async ({page,context})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:390,height:900});
 await page.addInitScript(()=>{
  window.localStorage.setItem('rallyhub-social-announcement-priority-v1','off');
  window.testRoundAudio=[];
  Object.defineProperty(window,'AudioContext',{configurable:true,value:class {
   currentTime=0; state='running'; destination={};
   createOscillator(){return {frequency:{setValueAtTime(){}},connect(){},start(){window.testRoundAudio.push('beep');},stop(){}};}
   createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){}},connect(){}};}
  }});
  Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices:()=>[],cancel(){},resume(){},speak(u){window.testRoundAudio.push(u.text);}}});
 });
 await page.clock.install({time:new Date('2026-12-11T16:55:00Z')});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await unseededDraw(page);
 await page.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 await expect(page.getByRole('timer')).toContainText('10:00 · ready');
 await page.getByRole('button',{name:'Reduce next wave by one minute'}).click();
 await expect(page.getByRole('timer')).toContainText('9:00 · ready');
 await page.getByRole('button',{name:'Reset next wave'}).click();
 await expect(page.getByRole('timer')).toContainText('10:00 · ready');
 await page.getByLabel('Next unstarted wave (minutes)').fill('2');
 await page.getByRole('button',{name:'Start this wave',exact:true}).click();
 await expect(page.getByText('Wave started on all listed courts.',{exact:true})).toBeVisible();
 await expect(page.getByRole('timer')).toContainText('2 minutes on the courts');
 await page.clock.runFor(750);
 await expect.poll(()=>page.evaluate(()=>window.testRoundAudio)).toEqual(['beep','beep','beep','Start round.']);
 await page.getByRole('button',{name:'Increase active wave by one minute'}).click();
 await expect(page.getByRole('timer')).toContainText('3 minutes on the courts');
 await page.getByRole('button',{name:'Reduce active wave by one minute'}).click();
 await expect(page.getByRole('timer')).toContainText('2 minutes on the courts');
 await page.clock.runFor(120000);
 await expect(page.getByText('Time is up. Enter and save the scores.',{exact:true})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.testRoundAudio)).toEqual(['beep','beep','beep','Start round.','5','4','3','2','1','beep','beep','beep','Hand in your scores.']);
 expect(net).toEqual([]);
});

test('mobile Social timer pause, reload, resume and early end preserve draft scores and avoid duplicate cue',async({page,context,browser})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:390,height:900});
 const audio=()=>{window.testRoundAudio=[];Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices:()=>[],cancel(){},resume(){},speak(u){window.testRoundAudio.push(u.text);}}});};
 await page.addInitScript(audio);
 const at=new Date('2026-12-11T16:55:00Z'); await page.clock.install({time:at});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await unseededDraw(page);
 await page.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 await page.getByRole('button',{name:'Start this wave',exact:true}).click();
 await page.getByRole('button',{name:'Pause timer',exact:true}).click();
 const timer=page.getByRole('timer'); await expect(timer).toContainText('paused');
 const paused=await timer.innerText(); f.advance(30000);await page.clock.runFor(30000);
 expect(await timer.innerText()).toBe(paused);
 await page.getByLabel('Court 1 Team A score').fill('7');
 const follower=await browser.newContext(); await prepare(follower,'owner',f,net);
 const other=await follower.newPage(); await other.addInitScript(audio);
 await other.clock.install({time:new Date(+at+30000)}); await other.goto(page.url());
 await expect(other.getByRole('timer')).toContainText('paused');
 await page.getByRole('button',{name:'Resume timer',exact:true}).click();
 await expect(timer).not.toContainText('paused');
 const end=page.getByRole('button',{name:'End wave early → Scores',exact:true});
 page.once('dialog',d=>d.dismiss()); await end.click(); await expect(end).toBeVisible();
 page.once('dialog',d=>d.accept()); await end.click();
 await expect(page.getByText('Wave ended early. Enter and save the scores.',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Court 1 Team A score')).toHaveValue('7');
 await expect(page.getByRole('button',{name:'Save score for Court 1',exact:true})).toBeDisabled();
 await page.getByLabel('Court 1 Team B score').fill('4');
 await expect(page.getByRole('button',{name:'Save score for Court 1',exact:true})).toBeEnabled();
 await expect(page.getByRole('button',{name:'Start this wave',exact:true})).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>window.testRoundAudio.filter(x=>x==='Hand in your scores.'))).toHaveLength(1);
 await other.reload();await expect(other.getByText('Wave ended early. Enter and save the scores.',{exact:true})).toBeVisible();
 expect(await other.evaluate(()=>window.testRoundAudio)).toEqual([]);
 expect(net).toEqual([]);await follower.close();
});

test('Social seed order shows current numbers and saves a single change without redrawing',async({page,context})=>{
 const f=makeSocialTrialFixture(), net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:390,height:900});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await unseededDraw(page);
 const saved=JSON.parse([...f.rows.values()][0].state_json);
 await page.getByRole('button',{name:'Seed Order',exact:true}).click();
 const blend=page.getByRole('button',{name:'75% original seeds · 25% standings',exact:true});
 const save=page.getByRole('button',{name:'Save seed order',exact:true});
 const seed=(name)=>page.getByRole('textbox',{name:'Seed number for '+name,exact:true});
 const names=['Sam','Alex','Billie','Casey','Dara','Ellis','Frankie','Jamie','Morgan','Riley'];
 await expect(seed('Alex')).toHaveValue('1');
 await expect(seed('Sam')).toHaveValue('10');
 await expect(seed('Sam')).toHaveAttribute('inputmode','numeric');
 await expect(blend).toBeDisabled();
 await expect(page.getByText('Starting order shown A–Z.',{exact:false})).toBeVisible();
 await seed('Sam').fill('11');
 await seed('Sam').press('Enter');
 await expect(seed('Sam')).toHaveAttribute('aria-invalid','true');
 await expect(page.getByText('Use 1–10',{exact:true})).toBeVisible();
 await expect(save).toBeDisabled();
 await seed('Sam').fill('1');
 await expect(save).toBeEnabled();
 // Tapping Save while the input has focus applies the typed position.
 await save.click();
 await expect(blend).toBeEnabled();
 await blend.click();
 await expect(blend).toHaveAttribute('aria-pressed','true');
 const changed=JSON.parse([...f.rows.values()][0].state_json);
 expect(changed.originalSeedOrder.map(id=>changed.guests[id])).toEqual(names);
 expect(changed.waves).toEqual(saved.waves);
 expect(changed.ids).toEqual(saved.ids);
 await page.reload();
 await page.getByRole('button',{name:'Seed Order',exact:true}).click();
 await expect(blend).toHaveAttribute('aria-pressed','true');
 await expect(seed('Sam')).toHaveValue('1');
 await expect(seed('Riley')).toHaveValue('10');
 await seed('Riley').fill('2');
 await save.click();
 await expect(page.getByText('Confirmed',{exact:true})).toBeVisible();
 await page.reload();
 await page.getByRole('button',{name:'Seed Order',exact:true}).click();
 await expect(seed('Sam')).toHaveValue('1');
 await expect(seed('Riley')).toHaveValue('2');
 await expect(seed('Alex')).toHaveValue('3');
 if(process.env.SEED_MOBILE_VISUAL==='1'){
  await page.getByRole('heading',{name:'Knockout seeding',exact:true}).evaluate(el=>el.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/tmp/social-seed-editable.jpg',type:'jpeg',quality:42});
 }
 expect(net).toEqual([]);
});

test('Social scorecards share two-digit typing, paste and clear behaviour without blocking score save',async({page,context})=>{
 const f=makeSocialTrialFixture();
 await prepare(context,'owner',f,[]);
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 await page.setViewportSize({width:390,height:900});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await unseededDraw(page);
 await page.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 const a=page.getByRole('textbox',{name:'Court 1 Team A score',exact:true});
 await expect(a).toHaveCount(0);
 await page.getByRole('button',{name:'Start this wave',exact:true}).click();
 await expect(a).toHaveAttribute('inputmode','numeric');
 await expect(a).toHaveAttribute('maxlength','2');
 await a.pressSequentially('123');
 await expect(a).toHaveValue('12');
 await a.fill('');
 await expect(a).toHaveValue('');
 await page.evaluate(()=>navigator.clipboard.writeText('987'));
 await a.press('Control+v');
 await expect(a).toHaveValue('98');
 await a.fill('');
 await page.evaluate(()=>navigator.clipboard.writeText('-1'));
 await a.press('Control+v');
 await expect(a).toHaveValue('');
 await a.fill('99');
 await page.getByRole('textbox',{name:'Court 1 Team B score',exact:true}).fill('0');
 await page.getByRole('textbox',{name:'Court 2 Team A score',exact:true}).fill('10');
 await page.getByRole('textbox',{name:'Court 2 Team B score',exact:true}).fill('7');
 f.advance(10*60*1000);
 await page.getByRole('button',{name:'Save score for Court 1',exact:true}).click();
 await page.getByRole('button',{name:'Save score for Court 2',exact:true}).click();
 await page.getByRole('button',{name:'Next: confirm wave',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Qualification 2',exact:true})).toBeVisible();
 const saved=JSON.parse([...f.rows.values()][0].state_json).waves[0].courts[0].result;
 expect([saved.scoreA,saved.scoreB]).toEqual([99,0]);
});

test('Social draw highlights newly repeated partners and opponents across waves but still saves and continues',async({page,context})=>{
 const f=makeSocialTrialFixture();
 await prepare(context,'owner',f,[]);
 await page.setViewportSize({width:390,height:900});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await unseededDraw(page);
 const panel=page.getByRole('region',{name:'Qualification draw',exact:true});
 await expect(panel).toBeVisible();
 const initial=JSON.parse([...f.rows.values()][0].state_json);
 const {checkFairness,qualificationSlotIssues}=await page.evaluate(async()=>{
  const results=await Promise.all([import('/src/lib/tournivalEngine.js'),import('/src/lib/tournivalQualificationSlotIssues.js')]);
  window.sharedCheck=results[0].checkFairness;window.sharedSlotCheck=results[1].qualificationSlotIssues;
  return {checkFairness:typeof window.sharedCheck,qualificationSlotIssues:typeof window.sharedSlotCheck};
 });
 expect([checkFairness,qualificationSlotIssues]).toEqual(['function','function']);
 const proposal=await page.evaluate(waves=>{
  const rounds=waves.map((w,j)=>({...w,roundNumber:j+1}));
  const marks=items=>window.sharedSlotCheck(items,window.sharedCheck(items));
  const baseline=marks(rounds).get(1)??new Map();
  const labels=['Repeated partner','Repeated opponent'];
  for(let a=0;a<8;a++)for(let b=a+1;b<8;b++){
   const edited=structuredClone(rounds);
   const get=(i)=>[edited[0].courts[Math.floor(i/4)][i%4<2?'teamA':'teamB'],i%2];
   const [first,ia]=get(a),[second,ib]=get(b),p=first[ia];first[ia]=second[ib];second[ib]=p;
   const after=marks(edited).get(1)??new Map();
   const added=labels.map(label=>[...after].find(([id,issue])=>issue.labels.includes(label)&&!baseline.get(id)?.labels.includes(label))?.[0]);
   if(added.every(Boolean))return {a,b,added};
  }
  return null;
 },initial.waves.filter(w=>w.type==='qualification'));
 expect(proposal).not.toBeNull();
 const bySeat=n=>panel.getByTestId('social-draw-slot-'+Math.floor(n/4)+':'+n%4);
 const slot=id=>{const [court,side,seat]=id.split(':');return bySeat(Number(court)*4+(side==='B'?2:0)+Number(seat));};
 const swap=async()=>{await bySeat(proposal.a).click();await bySeat(proposal.b).click();};
 const labels=['Repeated partner','Repeated opponent'];
 const alerts=panel.locator('details[aria-label="Qualification draw advisories"]');
 const save=panel.getByRole('button',{name:'Save draw changes',exact:true});
 await swap();
 for(const [j,id] of proposal.added.entries()){
  await expect(slot(id)).toHaveAttribute('data-draw-issue','advisory');
  await expect(slot(id)).toContainText(labels[j]);
 }
 await alerts.locator('summary').click();
 await expect(alerts.getByText('Qualification 1',{exact:true})).toBeVisible();
 for(const id of proposal.added)await expect(alerts.locator('li').first()).toContainText('Court '+(Number(id.split(':')[0])+1));
 await panel.getByRole('button',{name:'Qualification 2',exact:true}).click();
 await expect(alerts.getByText('Qualification 1',{exact:true})).toBeVisible();
 await panel.getByRole('button',{name:/^Qualification 1 · Up next$/}).click();
 for(const [j,id] of proposal.added.entries())await expect(slot(id)).toContainText(labels[j]);
 await swap();
 for(const [j,id] of proposal.added.entries())await expect(slot(id)).not.toContainText(labels[j]);
 await swap();
 await expect(save).toBeEnabled();
 await save.click();
 await expect(save).toHaveCount(0);
 const updated=JSON.parse([...f.rows.values()][0].state_json);
 expect(updated.waves[0].courts).not.toEqual(initial.waves[0].courts);
 for(const [j,id] of proposal.added.entries())await expect(slot(id)).toContainText(labels[j]);
 await panel.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Qualification 1',exact:true})).toBeVisible();
});

test('two authorised accounts save different courts, preserve partial results, and resolve same-court conflicts',async({page,context,browser})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await unseededDraw(page);
 await page.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 await page.getByRole('button',{name:'Start this wave',exact:true}).click();
 const [record]=[...f.rows.values()];
 // Fixture-only access grant: same roles the real service accepts; no real records.
 f.rows.set(record.event_slug,{...record,host_user_id:allowed.id,host_expiration_ms:record.expiration_ms});
 f.advance(10*60*1000);
 const observer=await Promise.all([context.waitForEvent('page'),page.getByRole('link',{name:'Open player preview',exact:true}).click()]).then(a=>a[0]);
 const guestContext=await browser.newContext();
 await prepare(guestContext,'allowed',f,net);
 const guest=await guestContext.newPage();
 await guest.goto(page.url());
 await expect(guest.getByText('Host access is limited to this event.',{exact:true})).toBeVisible();
 const enter=async(p,c,a,b)=>{
   await p.getByRole('textbox',{name:'Court '+c+' Team A score',exact:true}).fill(a);
   await p.getByRole('textbox',{name:'Court '+c+' Team B score',exact:true}).fill(b);
 };
 const save=(p,c)=>p.getByRole('button',{name:'Save score for Court '+c,exact:true}).click();
 await enter(page,1,'11','7');await enter(guest,2,'10','6');
 await Promise.all([save(page,1),save(guest,2)]);
 await expect.poll(()=>Object.keys(JSON.parse(f.rows.get(record.event_slug).state_json).current.savedScores||{}).length).toBe(2);
 await page.reload();await guest.reload();
 await expect(page.getByText('Court 1 saved: 11–7',{exact:true})).toBeVisible();
 await expect(guest.getByText('Court 2 saved: 10–6',{exact:true})).toBeVisible();
 await expect(observer.getByText(/Round 1 · Court 1/)).toBeVisible();
 await expect(observer.getByText('11–7',{exact:true})).toBeVisible();
 await expect(observer.getByText('10–6',{exact:true})).toBeVisible();
 await expect(observer.getByRole('button',{name:/save score|correct score/i})).toHaveCount(0);
 await page.getByRole('button',{name:'Correct score for Court 1'}).click();
 await guest.getByRole('button',{name:'Correct score for Court 1'}).click();
 await enter(page,1,'12','7');await enter(guest,1,'13','8');
 await page.getByRole('button',{name:'Save correction for Court 1'}).click();
 await expect(page.getByText('Court 1 saved: 12–7',{exact:true})).toBeVisible();
 await guest.getByRole('button',{name:'Save correction for Court 1'}).click();
 await expect(guest.getByText(/latest scores are shown/i)).toBeVisible();
 await guest.getByRole('button',{name:'Cancel correction'}).click();
 await expect(guest.getByText('Court 1 saved: 12–7',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Next: confirm wave'}).click();
 await expect(page.getByRole('heading',{name:'Qualification 2',exact:true})).toBeVisible();
 await guestContext.close();
});

test('straight final shows neutral gold and silver only in the same host and player podiums',async({page,context})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net,false);
 await page.setViewportSize({width:390,height:900});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await page.getByRole('combobox',{name:'Knockout',exact:true}).selectOption('2');
 await unseededDraw(page);
 await page.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 const preview=await Promise.all([context.waitForEvent('page'),page.getByRole('link',{name:'Open player preview',exact:true}).click()]).then(a=>a[0]);
 const score=async()=>{
  await page.getByRole('button',{name:'Start this wave',exact:true}).click();
  const scores=page.getByRole('textbox',{name:/Court \d Team [AB] score/});
  await expect(scores.first()).toBeVisible();
  const inputs=await scores.all();
  for(let i=0;i<inputs.length;i++)await inputs[i].fill(i%2?'6':'11');
  f.advance(10*60*1000);
  for(let court=1;court<=inputs.length/2;court++){
   await page.getByRole('button',{name:'Save score for Court '+court,exact:true}).click();
   await expect(page.getByText(new RegExp('^Court '+court+' saved:'))).toBeVisible();
  }
  await page.getByRole('button',{name:'Next: confirm wave',exact:true}).click();
 };
 await score();
 page.on('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'End qualification & review knockouts'}).click();
 await page.getByRole('button',{name:'Save & publish knockouts'}).click();
 await expect(page.getByRole('heading',{name:'Final',exact:true})).toBeVisible();
 await expect(page.getByText(/^4 on court · 6 sitting out:/)).toBeVisible();
 await score();
 for(const screen of [page,preview]){
  const medals=screen.getByTestId('tournival-podium');
  await expect(medals).toBeVisible({timeout:18000});
  expect((await medals.locator('svg text').allTextContents()).sort()).toEqual(['1','1','2','2']);
  await expect(medals.getByRole('heading',{name:'Bronze',exact:true})).toHaveCount(0);
  await expect(medals.locator('img')).toHaveCount(0);
 }
 expect(net).toEqual([]);
});

test('Social mobile host can look back from an active wave without changing its state',async({page,context})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:390,height:900});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 const guide=page.getByRole('region',{name:'Host journey',exact:true});
 await expect(guide.getByRole('button',{name:/^1\. Event setup/})).toHaveAttribute('aria-current','step');
 await expect(guide.getByRole('button',{name:/^6\. Podium/})).toBeDisabled();
 await unseededDraw(page);
 await expect(guide.getByRole('button',{name:/^3\. Draw/})).toHaveAttribute('aria-current','step');
 await expect(guide.getByRole('button',{name:/^2\. Seed order .*skipped/})).toBeEnabled();
 const revision=()=>[...f.rows.values()][0].revision;
 const drawRev=revision();
 await guide.getByRole('button',{name:'Back a step',exact:true}).click();
 await expect(guide.getByText('Reviewing step 2 · current step 3')).toBeVisible();
 await guide.getByRole('button',{name:'Return to current step',exact:true}).click();
 await guide.getByRole('button',{name:'Open Live Scoring',exact:true}).click();
 expect(revision()).toBe(drawRev);
 await page.getByRole('button',{name:'Start this wave',exact:true}).click();
 await expect(guide.getByRole('button',{name:/^4\. Score waves/})).toHaveAttribute('aria-current','step');
 await expect(guide.getByRole('button',{name:/^5\. Knockouts/})).toBeDisabled();
 await page.getByLabel('Court 1 Team A score').fill('7');
 const underwayRev=revision();
 for(const step of [/^1\. Event setup/,/^2\. Seed order/,/^3\. Draw/])await guide.getByRole('button',{name:step}).click();
 await guide.getByRole('button',{name:'Return to current step',exact:true}).click();
 await expect(page.getByLabel('Court 1 Team A score')).toHaveValue('7');
 const box=await guide.boundingBox();
 expect(box.x+box.width).toBeLessThanOrEqual(390);
 expect(revision()).toBe(underwayRev);
 await page.reload();
 await expect(guide.getByRole('button',{name:/^4\. Score waves/})).toHaveAttribute('aria-current','step');
 expect(revision()).toBe(underwayRev);
});

test('fair wave choice and per-wave waiting are visible before Create on mobile',async({page,context})=>{
 const f=makeSocialTrialFixture(), net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:390,height:900});
 await page.goto('/social-tournival');
 await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await page.getByLabel('Plan qualification by').selectOption('waves');
 const waves=page.getByRole('combobox',{name:'Qualification waves',exact:true});
 await expect(waves.locator('option[value="4"]')).toHaveCount(0);
 await waves.selectOption('3');
 await expect(page.getByText('Courts used per wave: 2, 2, 1')).toBeVisible();
 await expect(page.getByText('Players sitting out per wave: 2, 2, 6')).toBeVisible();
 await expect(page.getByText('10 players · 2 games each · 2 courts booked',{exact:true})).toBeVisible();
 await page.getByLabel('Booked courts').fill('3');
 await expect(page.getByText('Up to 2 of 3 booked courts can be used: doubles needs four players per court.')).toBeVisible();
 await page.getByLabel('Booked courts').fill('2');
 const knockout=page.getByRole('combobox',{name:'Knockout',exact:true});
 await knockout.selectOption('2');
 await expect(page.getByText('30 min qualifying (3 waves) · 10 min final (1 wave)',{exact:true})).toBeVisible();
 await page.getByLabel('Player names, one per line').fill(Array.from({length:16},(_,i)=>'Sample '+(i+1)).join('\n'));
 await waves.selectOption('4');
 await knockout.selectOption('8');
 await expect(page.getByText('40 min qualifying (4 waves) · 20 min quarter-final (2 waves) · 10 min semi-final (1 wave) · 10 min gold final + bronze (1 wave)',{exact:true})).toBeVisible();
 await knockout.selectOption('4');
 await page.getByLabel('Player names, one per line').fill(Array.from({length:12},(_,i)=>'Sample '+(i+1)).join('\n'));
 await page.getByLabel('Booked courts').fill('3');
 await waves.selectOption('4');
 await expect(page.getByText('12 players · 4 games each · 3 courts booked',{exact:true})).toBeVisible();
 await expect(page.getByText('Courts used per wave: 3, 3, 3, 3')).toBeVisible();
 await expect(page.getByRole('combobox',{name:'Knockout',exact:true}).locator('option[value="8"]')).toHaveAttribute('disabled','');
 await page.getByRole('combobox',{name:'Scoring',exact:true}).selectOption('first_15_by2');
 await expect(page.getByText('15 min per qualifying wave · 15 min per early knockout wave · 22 min per medal wave · estimate only',{exact:true})).toBeVisible();
 await page.getByText('Planning assumptions',{exact:true}).click();
 await page.getByLabel('Semi-final / quarter-final estimate (minutes)').fill('12');
 await expect(page.getByText('15 min per qualifying wave · 12 min per early knockout wave · 22 min per medal wave · estimate only',{exact:true})).toBeVisible();
 await unseededDraw(page);
 await expect(page.getByRole('heading',{name:'Qualification draw',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Qualification 4',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Qualification 5',exact:true})).toHaveCount(0);
 expect(net).toEqual([]);
});

test('approved host returns to copy an event; assigned scorer can score without host access',async({browser})=>{
 const f=makeSocialTrialFixture(),net=[];
 const admin=await browser.newContext(), host=await browser.newContext(), scorer=await browser.newContext();
 await prepare(admin,'owner',f,net); await prepare(host,'allowed',f,net); await prepare(scorer,'stranger',f,net);
 const a=await admin.newPage(),h=await host.newPage(),s=await scorer.newPage();
 await a.goto('/social-tournival');
 await a.getByLabel('RallyHub sign-in email').fill(allowed.email);
 await a.getByRole('button',{name:'Approve Social Host',exact:true}).click();
 await expect(a.getByText('host@example.invalid · approved')).toBeVisible();
 const call=async(action,body={})=>f.handle({user:allowed,body:{action,...body}});
 let created=(await call('new_tournament',{title:'Original social'})).body;
 const names=Array.from({length:10},(_,i)=>'Player '+(i+1)).join('\n');
 const setup=await call('setup',{event:created.event,revision:0,settings:{name:'Original social',names,courts:2,games:4,knockoutPairs:4,format:'timed',minutes:2}});
 expect(setup.status,JSON.stringify(setup.body)).toBe(200);
 await h.goto('/social-tournival');
 const originalCard=h.getByRole('article',{name:'Original social',exact:true});
 await expect(originalCard.getByRole('link',{name:'Resume Original social',exact:true})).toBeVisible();
 await originalCard.getByRole('link',{name:'Run another',exact:true}).click();
 await h.getByLabel('Starting point').selectOption('players');
 await h.getByLabel('Tournament name').fill('Next social');
 await h.getByRole('button',{name:'Create draft'}).click();
 await expect(h.getByLabel('Event name')).toHaveValue('Next social');
 expect([...f.rows.values()].filter(row=>row.title==='Next social')).toHaveLength(1);
 const copy=[...f.rows.values()].find(row=>row.title==='Next social');
 expect(copy.state_json).toBe('');expect(JSON.parse(copy.setup_json).names).toBe(names);
 await h.goto('/social-tournival/host/'+created.event);
 await h.getByRole('link',{name:'Manage court scorers'}).click();
 await h.getByLabel('Helper’s RallyHub email').fill(stranger.email);
 await h.getByRole('button',{name:'Appoint or replace scorer'}).click();
 await expect(h.getByText('Court 1: other@example.invalid')).toBeVisible();
 await s.goto('/social-tournival/host/'+created.event);
 await expect(s.getByText('This Social Tournival is not available to your account.')).toBeVisible();
 let row=[...f.rows.values()].find(row=>row.event_slug===created.event);
 const started=await call('start',{event:created.event,revision:row.revision,minutes:2});
 expect(started.status).toBe(200);
 f.advance(121_000);
 await s.goto('/social-tournival/score/'+created.event);
 await expect(s.getByRole('heading',{name:'Court 1 · Enter final score'})).toBeVisible();
 await expect(s.getByTestId('social-announcement-priority')).toHaveCount(0);
 await s.getByRole('textbox').nth(0).fill('11');
 await s.getByRole('textbox').nth(1).fill('7');
 await s.getByRole('button',{name:'Save final score'}).click();
 await expect(s.getByRole('status')).toHaveText('Saved: 11–7');
 a.on('dialog',dialog=>dialog.accept());
 await a.getByRole('button',{name:'Revoke Social Host',exact:true}).click();
 await expect(a.getByText('host@example.invalid · revoked')).toBeVisible();
 await s.getByRole('button',{name:'Refresh court'}).click();
 await expect(s.getByRole('alert')).toHaveText('This Social Tournival is not available to your account.');
 await h.reload();
 await expect(h.getByText('This Social Tournival is not available to your account.')).toBeVisible();
 await admin.close();await host.close();await scorer.close();
});

test('points rolling keeps other courts active and the player board shows real court assignments',async({page,context})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 const make=await f.handle({user:owner,body:{action:'create_rehearsal',title:'Rolling browser test'}});
 const event=make.body.event;
 const settings={name:'Rolling browser test',names:Array.from({length:16},(_,i)=>'Test '+(i+1)).join('\n'),courts:4,games:4,knockoutPairs:8,format:'first_11_by1',minutes:10};
 const setup=await f.handle({user:owner,body:{action:'setup',event,revision:0,settings}});
 expect(setup.status).toBe(200);
 await page.goto('/social-tournival/host/'+event);
 await page.getByRole('button',{name:'Open Live Scoring',exact:true}).first().click();
 await page.getByRole('button',{name:'Start rolling qualification'}).click();
 const active=page.getByRole('region',{name:'Live scoring'});
 await expect(active.getByRole('heading',{name:'Court 4 · Round 1'})).toBeVisible();
 await active.getByRole('textbox',{name:'Court 1 Team A score'}).fill('11');
 await active.getByRole('textbox',{name:'Court 1 Team B score'}).fill('7');
 await active.getByRole('button',{name:'Save score for Court 1'}).click();
 await expect(active.getByText('1 of 16 matches finished.',{exact:false})).toBeVisible();
 await expect(active.getByRole('heading',{name:'Court 4 · Round 1'})).toBeVisible();
 const player=await context.newPage();await player.goto('/social-tournival/player/'+event);
 await expect(player.getByRole('heading',{name:'Playing now'})).toBeVisible();
 await expect(player.getByRole('region',{name:'Playing now',exact:true}).getByRole('article',{name:'Court 4 · Round 1',exact:true})).toContainText('In play');
 page.on('dialog',dialog=>dialog.accept());
 await expect(active.getByTestId('social-announcement-priority')).toHaveCount(0);
 await active.getByRole('button',{name:'Stop calling new matches'}).click();
 await expect(active.getByText('No new matches will be called.',{exact:false})).toBeVisible();
 await active.getByText('Saved qualifying scores',{exact:true}).click();
 await active.getByRole('button',{name:'Correct score',exact:true}).first().click();
 await active.getByLabel('Correct team B').fill('8');
 await active.getByRole('button',{name:'Save correction',exact:true}).click();
 await expect(active.getByText(/11–8/)).toBeVisible();
 for(let court=1;court<=4;court++){
  const save=active.getByRole('button',{name:'Save score for Court '+court,exact:true});
  if(!(await save.count()))continue;
  await active.getByRole('textbox',{name:'Court '+court+' Team A score',exact:true}).fill('11');
  await active.getByRole('textbox',{name:'Court '+court+' Team B score',exact:true}).fill('7');
  await save.click();
  await expect(save).toHaveCount(0);
 }
 await active.getByRole('button',{name:'End qualification & review knockouts'}).click();
 await expect(page.getByRole('heading',{name:'Review knockout draft'})).toBeVisible();
 await page.getByTestId('social-knockout-slot-0:0').click();
 await page.getByTestId('social-knockout-slot-1:0').click();
 await page.getByRole('button',{name:'Save & publish knockouts'}).click();
 for(const courtCount of [4,2,2]){
  await page.getByRole('button',{name:'Start this wave',exact:true}).click();
  for(let court=1;court<=courtCount;court++){
   await active.getByRole('textbox',{name:'Court '+court+' Team A score',exact:true}).fill('11');
   await active.getByRole('textbox',{name:'Court '+court+' Team B score',exact:true}).fill('7');
   await active.getByRole('button',{name:'Save score for Court '+court,exact:true}).click();
   await expect(active.getByText(new RegExp('^Court '+court+' saved:'))).toBeVisible();
  }
  await active.getByRole('button',{name:'Next: confirm wave'}).click();
 }
 await expect(page.getByTestId('tournival-podium')).toBeVisible();
 await expect(player.getByTestId('tournival-podium')).toBeVisible({timeout:18000});
});

test('Social only offers Compass for four courts and sixteen players, and matches court cards to the available players',async({page,context,browser})=>{
 const f=makeSocialTrialFixture(),net=[];
 await prepare(context,'owner',f,net);
 await page.setViewportSize({width:390,height:900});
 const names=n=>Array.from({length:n},(_,i)=>'Player '+(i+1)).join('\n');
 const open=async(players,courts)=>{
  await page.goto('/social-tournival');
  await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
  await page.getByLabel('Player names, one per line').fill(names(players));
  await page.getByLabel('Booked courts').fill(String(courts));
  await page.getByLabel('Qualifying games per player').fill('2');
  return page.getByRole('combobox',{name:'Knockout',exact:true}).locator('option[value="compass"]');
 };
 for(const [players,courts,inUse] of [[10,2,2],[12,3,3],[16,3,3]]){
  await expect(await open(players,courts)).toHaveJSProperty('disabled',true);
  await unseededDraw(page);
  await page.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
  await expect(page.getByRole('region',{name:'Live scoring'}).locator('[data-testid^="trial-court-"]')).toHaveCount(inUse);
  const local=await context.newPage(),path=await page.getByRole('link',{name:'Open player preview',exact:true}).getAttribute('href');
  await local.goto(path);
  await local.getByRole('button',{name:'Fixtures',exact:true}).click();
  const first=local.getByRole('region',{name:'Qualification 1',exact:true});
  await expect(first.getByRole('article')).toHaveCount(inUse);
  await expect(first).toContainText((players-4*inUse)+' sitting out');
  await local.close();
 }
 await expect(await open(16,4)).toHaveJSProperty('disabled',false);
 await page.getByRole('combobox',{name:'Knockout',exact:true}).selectOption('compass');
 await expect(page.getByText('68 minutes total · finish around 15:08',{exact:true})).toBeVisible();
 // Repeat using actual role boundaries: approved host link and signed-out shared player link.
 expect((await f.handle({user:owner,body:{action:'host_approval',email:allowed.email,decision:'approved'}})).status).toBe(200);
 const created=await f.handle({user:allowed,body:{action:'new_tournament',title:'Four-court Social Compass'}});
 expect(created.status).toBe(201);
 const hostContext=await browser.newContext({viewport:{width:390,height:900}});
 const playerContext=await browser.newContext({viewport:{width:390,height:900}});
 await prepare(hostContext,'allowed',f,net);
 await prepare(playerContext,'none',f,net);
 const live=await hostContext.newPage();
 await live.goto('/social-tournival/host/'+created.body.event);
 await live.getByLabel('Player names, one per line').fill(names(16));
 await live.getByLabel('Booked courts').fill('4');
 await live.getByLabel('Qualifying games per player').fill('2');
 await live.getByRole('combobox',{name:'Knockout',exact:true}).selectOption('compass');
 await unseededDraw(live);
 const issued=live.waitForResponse(r=>r.url().endsWith('/__social_native_fixture')&&r.request().postDataJSON().action==='issue_player');
 await live.getByRole('button',{name:'Generate player link',exact:true}).click();
 const {playerToken}=await (await issued).json();
 await expect(live.getByRole('button',{name:'Copy player link',exact:true})).toBeVisible();
 await live.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 const local=await playerContext.newPage();
 await local.goto(origin+'/social-tournival/player/shared#'+playerToken);
 await expect(local.getByRole('region',{name:'Qualification 1',exact:true}).getByRole('article')).toHaveCount(4);
 let playerNavigations=0,hostNavigations=0;
 local.on('framenavigated',frame=>{if(frame===local.mainFrame())playerNavigations++;});
 live.on('framenavigated',frame=>{if(frame===live.mainFrame())hostNavigations++;});
 const round=async()=>{
  await expect(live.getByRole('region',{name:'Live scoring'}).locator('[data-testid^="trial-court-"]')).toHaveCount(4);
  await live.getByRole('button',{name:'Start this wave',exact:true}).click();
  f.advance(10*60*1000);
  for(let court=1;court<=4;court++){
   await live.getByRole('textbox',{name:'Court '+court+' Team A score',exact:true}).fill('11');
   await live.getByRole('textbox',{name:'Court '+court+' Team B score',exact:true}).fill(String(5+court));
   await live.getByRole('button',{name:'Save score for Court '+court,exact:true}).click();
   await expect(live.getByText(new RegExp('^Court '+court+' saved:'))).toBeVisible();
  }
  await live.getByRole('button',{name:'Next: confirm wave'}).click();
 };
 await round();
 await round();
 await expect(live.getByRole('heading',{name:'Review knockout draft',exact:true})).toBeVisible();
 const lastQ=local.getByRole('region',{name:'Qualification 2',exact:true});
 await expect(lastQ.getByText('11–9',{exact:true})).toBeVisible();
 await expect(local.getByRole('region',{name:'Compass quarter-finals',exact:true})).toHaveCount(0);
 await live.getByRole('button',{name:'Save & publish knockouts',exact:true}).click();
 await expect(live.getByRole('heading',{name:'Compass quarter-finals',exact:true})).toBeVisible();
 await expect(local.getByRole('heading',{name:'Knockout draw and results',exact:true})).toBeVisible();
 await local.getByRole('button',{name:'Fixtures',exact:true}).click();
 const quarters=local.getByRole('region',{name:'Compass quarter-finals',exact:true});
 await expect(quarters.getByRole('article')).toHaveCount(4);
 await round();
 await expect(live.getByTestId('trial-court-3')).toContainText('Plate semi-final 1');
 await expect(live.getByTestId('trial-court-1')).toContainText('Cup semi-final 1');
 await expect(quarters.getByRole('article',{name:'Court 4 · Quarter-final 4',exact:true})).toContainText('11–9');
 const semifinals=local.getByRole('region',{name:'Cup and Plate semi-finals',exact:true});
 await expect(semifinals.getByRole('article')).toHaveCount(4);
 await round();
 await expect(live.getByTestId('trial-court-3')).toContainText('5th/6th playoff');
 await expect(live.getByTestId('trial-court-4')).toContainText('7th/8th playoff');
 await expect(semifinals.getByRole('article',{name:'Court 4 · Plate semi-final 2',exact:true})).toContainText('11–9');
 await round();
 await expect(live.getByTestId('tournival-podium')).toBeVisible();
 await expect(local.getByTestId('tournival-podium')).toBeVisible({timeout:18000});
 await local.getByRole('button',{name:'Fixtures',exact:true}).click();
 const placements=local.getByRole('region',{name:'Compass placement finals',exact:true});
 await expect(placements.getByRole('article')).toHaveCount(4);
 await expect(placements.getByRole('article',{name:'Court 4 · 7th/8th playoff',exact:true})).toContainText('Confirmed');
 await expect(placements).toContainText('0 sitting out');
 expect(playerNavigations).toBe(0);
 expect(hostNavigations).toBe(0);
 await hostContext.close();
 await playerContext.close();
 expect(net).toEqual([]);
});

test('live court scorer refreshes the open host and player without overwriting another score draft or excessive reads',async({browser})=>{
 const f=makeSocialTrialFixture(),net=[];
 const host=await browser.newContext(),scorer=await browser.newContext(),player=await browser.newContext();
 await prepare(host,'allowed',f,net);await prepare(scorer,'stranger',f,net);await prepare(player,'none',f,net);
 const h=await host.newPage(),s=await scorer.newPage(),p=await player.newPage();
 await h.clock.install();
 await h.clock.pauseAt(new Date(Date.now()+1000));
 let observations=0,hostNavigations=0,playerNavigations=0;
 const observing=r=>r.url().endsWith('/__social_native_fixture')&&r.request().postDataJSON()?.action==='observe_scores';
 h.on('request',req=>{if(req.url().endsWith('/__social_native_fixture')&&req.postDataJSON()?.action==='observe_scores')observations++;});
 const ask=(body,user=allowed)=>f.handle({user,body});
 await ask({action:'host_approval',email:allowed.email,decision:'approved'},owner);
 let snap=(await ask({action:'new_tournament',title:'Observer probe'})).body;
 const event=snap.event;
 const call=async(action,extras={})=>{const r=await ask({action,event,revision:snap.revision,...extras});expect(r.status).toBe(200);snap=r.body;return r.body;};
 const names=Array.from({length:10},(_,i)=>'Test '+(i+1)).join('\n');
 await call('setup',{settings:{name:'Observer probe',names,courts:2,games:4,knockoutPairs:4,format:'timed',minutes:2}});
 await call('appoint_scorer',{court:1,email:stranger.email});
 const token=(await call('issue_player')).playerToken;
 await h.goto('/social-tournival/host/'+event);
 await h.getByRole('button',{name:'Open Live Scoring',exact:true}).first().click();
 await h.clock.runFor(12000);
 expect(observations).toBe(0); // ready but not playing
 await h.getByRole('button',{name:'Start this wave',exact:true}).click();
 const courtTwo=h.getByRole('textbox',{name:'Court 2 Team A score',exact:true});
 await expect(courtTwo).toBeVisible();
 await courtTwo.fill('12');
 f.advance(121000);
 await p.goto(origin+'/social-tournival/player/shared#'+token);
 await expect(p.getByRole('region',{name:'Qualification 1',exact:true})).toBeVisible();
 h.on('framenavigated',frame=>{if(frame===h.mainFrame())hostNavigations++;});
 p.on('framenavigated',frame=>{if(frame===p.mainFrame())playerNavigations++;});
 await s.goto('/social-tournival/score/'+event);
 await s.getByRole('textbox').nth(0).fill('11');
 await s.getByRole('textbox').nth(1).fill('7');
 await s.getByRole('button',{name:'Save final score'}).click();
 await expect(s.getByRole('status')).toHaveText('Saved: 11–7');
 await expect(p.getByText('11–7',{exact:true})).toBeVisible();
 await h.bringToFront();
 await h.clock.runFor(11000);
 expect(observations).toBe(0);
 let observed=h.waitForResponse(observing);
 await h.clock.runFor(1500);
 expect((await (await observed).json()).revision).toBeGreaterThan(snap.revision);
 await expect(h.getByText('Court 1 saved: 11–7',{exact:true})).toBeVisible();
 await expect(courtTwo).toHaveValue('12');
 // Repeat four conditional reads during the next 48 virtual seconds.
 for(let i=0;i<4;i++){
  observed=h.waitForResponse(observing);
  await h.clock.runFor(12500);
  expect(await (await observed).json()).toEqual({unchanged:true});
 }
 expect(observations).toBe(5);
 expect(hostNavigations).toBe(0);
 expect(playerNavigations).toBe(0);
 await h.getByRole('button',{name:'Draw',exact:true}).click();
 await h.clock.runFor(13000);
 expect(observations).toBe(5);
 await h.getByRole('button',{name:'Live Scoring',exact:true}).click();
 await expect(courtTwo).toHaveValue('12');
 await host.close();await scorer.close();await player.close();
});

const vw=[['phone',360,800],['tablet',800,1024],['desktop',1440,900]];
async function pack(browser,name,tiles){
 if(!process.env.SOCIAL_VISUAL_SETS)return;
 const page=await browser.newPage({viewport:{width:950,height:700}});
 await page.setContent('<body style="font:17px sans-serif"><div style="width:930px;display:grid;grid-template-columns:repeat(3,300px);gap:8px;align-items:start">'+tiles.map(([label,img])=>'<div><b>'+label+'</b><br><img style="max-width:295px;max-height:520px;object-fit:contain;object-position:top left" src="data:image/jpeg;base64,'+img+'"></div>').join('')+'</div>');
 await page.screenshot({path:'/tmp/social-review-'+name+'.jpg',type:'jpeg',quality:44,fullPage:true});
 await page.close();
}
async function capture(page,target,label,tiles){
 await expect(target).toBeVisible();
 await target.evaluate(el=>window.scrollBy(0,el.getBoundingClientRect().top-105));
 const metrics=await page.evaluate(()=>({width:innerWidth,viewportOverflow:document.documentElement.scrollWidth-innerWidth,visibleText:document.querySelector('main')?.innerText.length}));
 expect(metrics.viewportOverflow,label).toBeLessThanOrEqual(1);
 if(process.env.SOCIAL_VISUAL_SETS)tiles.push([label,(await page.screenshot({type:'jpeg',quality:38,animations:'disabled'})).toString('base64')]);
}
test('responsive visual rehearsal, setup through podium',async({browser})=>{
 test.setTimeout(105000);
 const f=makeSocialTrialFixture(),net=[],r=async(user,body)=>f.handle({user,body});
 expect((await r(owner,{action:'host_approval',email:allowed.email,decision:'approved'})).status).toBe(200);
 const newEvent=await r(allowed,{action:'new_tournament',title:'December Social RallyHub Championship and Placement Playoffs'});
 expect(newEvent.status).toBe(201);
 const {event}=newEvent.body;
 const hc=await browser.newContext(),pc=await browser.newContext();
 await prepare(hc,'allowed',f,net);await prepare(pc,'none',f,net);
 const host=await hc.newPage(), player=await pc.newPage();
 const setupTiles=[], hostTiles=[], playerTiles=[], courtTiles=[];
 let simTime=Date.parse('2026-12-11T16:55:00Z');
 await host.clock.setFixedTime(new Date(simTime));
 const hostTab=name=>host.getByRole('navigation',{name:'Session host navigation'}).getByRole('button',{name,exact:true});
 const playerTab=name=>player.getByRole('navigation',{name:'Player session navigation'}).getByRole('button',{name,exact:true});
 const heading=(page,name)=>page.getByRole('heading',{name,exact:true});
 await host.setViewportSize({width:360,height:800});
 await host.goto('/social-tournival/host/'+event);
 const earlyHelp=host.getByText('Host help',{exact:true});
 for(const [device,width,height] of vw){
  await host.setViewportSize({width,height});
  await expect(earlyHelp,device+' help is visible before a draw').toBeInViewport();
 }
 await earlyHelp.click();
 await expect(host.getByText('Live competition.',{exact:true})).toBeVisible();
 await expect(host.getByText('Set up the event:',{exact:true})).toBeVisible();
 await earlyHelp.click();
 await host.setViewportSize({width:360,height:800});
 const setup=host.getByTestId('social-event-setup');
 await host.getByLabel('Player names, one per line').fill(Array.from({length:16},(_,i)=>'Sample Player '+(i+1)).join('\n'));
 await host.getByLabel('Booked courts').fill('4');
 await host.getByLabel('Qualifying games per player').fill('2');
 await host.getByRole('combobox',{name:'Knockout',exact:true}).selectOption('compass');
 await host.getByText('Planning assumptions',{exact:true}).click();
 for(const [device,width,height] of vw){
  await host.setViewportSize({width,height});
  const clipped=await setup.locator('input,select,textarea').evaluateAll(nodes=>nodes.filter(el=>el.offsetWidth>0).map(e=>[e,e.getBoundingClientRect()]).filter(([e,b])=>b.right>innerWidth||b.left<0).map(([e,b])=>[e.labels?.[0]?.innerText,b.left,b.right]));
  expect(clipped,device+' setup fields').toEqual([]);
  const cols=await setup.getByLabel('Event name').evaluate(el=>getComputedStyle(el.parentElement.parentElement).gridTemplateColumns.split(' ').length);
  expect(cols,device+' setup columns').toBe(device==='phone'?1:device==='tablet'?2:3);
  await capture(host,heading(host,'Set up your event'),'Setup · '+device,setupTiles);
 }
 await host.setViewportSize({width:360,height:800});
 await unseededDraw(host);
 await heading(host,'Qualification draw').waitFor();
 await capture(host,heading(host,'Qualification draw'),'Host · editable draw',hostTiles);
 await hostTab('Seed Order').click();
 await capture(host,heading(host,'Knockout seeding'),'Host · editable seeds',hostTiles);
 await host.getByText('Host help',{exact:true}).click();
 await capture(host,host.getByText('Host help',{exact:true}),'Host help · timed event',hostTiles);
 await host.getByText('Host help',{exact:true}).click();
 const issued=host.waitForResponse(resp=>resp.url().endsWith('/__social_native_fixture')&&resp.request().postDataJSON().action==='issue_player');
 await host.getByRole('button',{name:'Generate player link',exact:true}).click();
 const token=(await (await issued).json()).playerToken;
 expect(token).toBeTruthy();
 await player.setViewportSize({width:360,height:800});
 await player.goto('/social-tournival/player/shared#'+token);
 await capture(player,player.getByRole('region',{name:'Qualification 1',exact:true}),'Player · fixtures',playerTiles);
 await hostTab('Live Scoring').click();
 await capture(host,heading(host,'Qualification 1'),'Host · ready to start',hostTiles);
 await host.getByRole('button',{name:'Start this wave',exact:true}).click();
 await expect(host.getByText('Wave started on all listed courts.',{exact:true})).toBeVisible();
 await capture(host,host.getByRole('timer'),'Host · timer running',hostTiles);
 await playerTab('Live').click();
 await capture(player,heading(player,'Courts'),'Player · courts in play',playerTiles);
 for(const [device,width,height] of vw){
  for(const screen of [host,player])await screen.setViewportSize({width,height});
  const grid=host.getByRole('region',{name:'Live scoring'}).getByTestId('tournival-court-grid');
  await expect(grid.locator('article')).toHaveCount(4);
  const cols=await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
  expect(cols,device+' live court columns').toBe(device==='phone'?1:device==='tablet'?2:4);
  await capture(host,host.getByTestId('trial-court-1'),'Active courts · '+device,courtTiles);
  const playerPanel=heading(player,'Courts').locator('..');
  const playerFit=await playerPanel.locator('article').evaluateAll(cards=>cards.every(c=>c.getBoundingClientRect().right<=innerWidth));
  expect(playerFit,device+' player court cards').toBe(true);
 }
 for(const screen of [host,player])await screen.setViewportSize({width:360,height:800});
 const score=async()=>{
  f.advance(10*60*1000);
  simTime+=10*60*1000; await host.clock.setFixedTime(new Date(simTime));
  for(let court=1;court<=4;court++){
   await host.getByRole('textbox',{name:'Court '+court+' Team A score',exact:true}).fill('11');
   await host.getByRole('textbox',{name:'Court '+court+' Team B score',exact:true}).fill('7');
   await host.getByRole('button',{name:'Save score for Court '+court,exact:true}).click();
   await expect(host.getByText('Court '+court+' saved: 11–7',{exact:true})).toBeVisible();
  }
 };
 await score();
 await capture(host,host.getByTestId('trial-court-1'),'Host · scores saved',hostTiles);
 await host.getByRole('button',{name:'Next: confirm wave'}).click();
 await playerTab('Standings').click();
 await expect(player.getByRole('region',{name:'Qualification standings'}).getByText('Waiting for the first confirmed scores.')).toHaveCount(0,{timeout:10000});
 await capture(player,heading(player,'Qualification standings'),'Player · standings with scores',playerTiles);
 await host.getByRole('button',{name:'Start this wave',exact:true}).click();
 await score();
 await host.getByRole('button',{name:'Next: confirm wave'}).click();
 await capture(host,heading(host,'Review knockout draft'),'Host · editable knockout',hostTiles);
 await host.getByRole('button',{name:'Save & publish knockouts'}).click();
 await capture(player,heading(player,'Knockout draw and results'),'Player · published knockouts',playerTiles);
 await expect(player.getByText('Quarter-final 1 · Court 1',{exact:true})).toBeVisible();
 for(const stage of ['Compass quarter-finals','Cup and Plate semi-finals','Compass placement finals']){
  await heading(host,stage).waitFor();
  await host.getByRole('button',{name:'Start this wave',exact:true}).click();
  await score();
  await host.getByRole('button',{name:'Next: confirm wave'}).click();
 }
 await capture(host,host.getByTestId('tournival-podium'),'Host · final podium',hostTiles);
 await capture(player,player.getByTestId('tournival-podium'),'Player · final podium',playerTiles);
 for(const n of ['My Event','Event Info','Venue & Contact'])await expect(playerTab(n)).toHaveCount(0);
 await pack(browser,'setup',setupTiles);await pack(browser,'courts',courtTiles);
 await pack(browser,'host-a',hostTiles.slice(0,4));await pack(browser,'host-b',hostTiles.slice(4));
 await pack(browser,'player',playerTiles);
 expect(net).toEqual([]);
 await hc.close();await pc.close();
});

test('Super Admin read-only monitor shows independently saved scores without changing host event',async({page,context})=>{
 const f=makeSocialTrialFixture(),net=[];
 const call=(user,body)=>f.handle({user,body});
 await call(owner,{action:'host_approval',email:allowed.email,decision:'approved'});
 const event=(await call(allowed,{action:'new_tournament',title:'Synthetic oversight event'})).body.event;
 let s=(await call(allowed,{action:'setup',event,revision:0,settings:{...DEFAULT_SOCIAL,name:'Synthetic oversight event',format:'timed'}})).body;
 const monitor=makeMonitor({clock:()=>Date.parse('2026-12-11T16:55:00Z'),listRows:async()=>[...f.rows.values()],findRow:async id=>f.rows.get(id),hostNames:async()=>new Map([[allowed.id,'Synthetic host']])});
 await prepare(context,'owner',{...f,handle:request=>['list','detail'].includes(request.body.action)?monitor(request):f.handle(request)},net);
 await page.setViewportSize({width:360,height:800});
 await page.goto('/social-tournival');
 const section=page.getByRole('region',{name:'Tournament monitor'});
 await section.getByRole('button',{name:'Open tournament monitor'}).click();
 await expect(section.getByText('Synthetic oversight event')).toBeVisible();
 await expect(section.getByText('No round started',{exact:true})).toBeVisible();
 await section.getByRole('button',{name:'View progress'}).click();
 await expect(section.getByText('No round started',{exact:true})).toBeVisible();
 await expect(section.getByRole('region',{name:'Player roster'})).toContainText('Alex');
 await expect(section.getByRole('region',{name:'Match results'})).toContainText('Alex');
 s=(await call(allowed,{action:'start',event,revision:s.revision,minutes:10})).body;
 f.advance(11*60000);
 const c=s.state.current,w=s.state.waves[s.state.index];
 s=(await call(allowed,{action:'save_court',event,revision:s.revision,waveIndex:s.state.index,startedAt:c.startedAt,matchId:w.courts[0].id,score:{a:11,b:6}})).body;
 const held=JSON.stringify([...f.rows]);
 await section.getByRole('button',{name:'Refresh',exact:true}).click();
 await expect(section.getByText(/1 scores saved/)).toBeVisible();
 await expect(section.getByText(/Court .*11–6 · Saved/)).toBeVisible();
 await expect(section.getByRole('region',{name:'Match results'}).getByText('Winner',{exact:true})).toBeVisible();
 expect(JSON.stringify([...f.rows])).toBe(held);
 expect(await section.getByRole('button').allTextContents()).not.toContain('Save score');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
 await section.getByRole('button',{name:'Close monitor'}).click();
 await expect(section.getByRole('button',{name:'Open tournament monitor'})).toBeVisible();
});


test('returning approved host resumes saved tournament before creating another',async({page,context})=>{
 const f=makeSocialTrialFixture(),net=[];
 await f.handle({user:owner,body:{action:'host_approval',email:allowed.email,decision:'approved'}});
 const created=(await f.handle({user:allowed,body:{action:'new_tournament',title:'Synthetic saved event'}})).body;
 const setup=await f.handle({user:allowed,body:{action:'setup',event:created.event,revision:0,settings:{...DEFAULT_SOCIAL,name:'Synthetic saved event'}}});
 expect(setup.status).toBe(200);
 await prepare(context,'allowed',f,net);
 await page.setViewportSize({width:360,height:800});
 await page.goto('/social-tournival');
 const resume=page.getByRole('region',{name:'Resume saved tournament'}).getByRole('link',{name:'Resume Synthetic saved event'});
 await expect(resume).toBeInViewport();
 await resume.click();
 await expect(page).toHaveURL(new RegExp('/social-tournival/host/'+created.event+'$'));
 await expect(page.getByRole('link',{name:'My Social Tournaments',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Return to live scoring',exact:true})).toBeVisible();
 await page.reload();
 await expect(page.getByRole('button',{name:'Return to live scoring',exact:true})).toBeVisible();
 expect(f.rows.size).toBe(1);
});

test('completed monitor presents roster, medals, named match cards and standings on a phone',async({page,context})=>{
 const f=makeSocialTrialFixture(),net=[],call=(user,body)=>f.handle({user,body});
 await call(owner,{action:'host_approval',email:allowed.email,decision:'approved'});
 const event=(await call(allowed,{action:'new_tournament',title:'Named monitor test'})).body.event;
 let s=(await call(allowed,{action:'setup',event,revision:0,settings:{...DEFAULT_SOCIAL,names:'Ava\nBea\nCora\nDee\nEve\nFay\nGia\nHope\nIvy',games:4,name:'Named monitor test',format:'timed'}})).body;
 const post=async(action,extras={})=>{const r=await call(allowed,{action,event,revision:s.revision,...extras});expect(r.status).toBe(200);s=r.body;};
 for(let i=0;i<7;i++){
  if(s.state.pendingKnockout){const players=s.state.pendingKnockout.draft.map(m=>[m.pair1.player1.id,m.pair1.player2.id,m.pair2.player1.id,m.pair2.player2.id]);await post('publish_knockout',{players});}
  const w=s.state.waves[s.state.index];await post('start',{minutes:10});f.advance(11*60000);await post('finish',{scores:Object.fromEntries(w.courts.map(m=>[m.id,{a:11,b:6}]))});
 }
 const board=(await call(allowed,{action:'player_preview',event})).body.board, before=JSON.stringify([...f.rows]);
 const monitor=makeMonitor({clock:()=>Date.parse('2026-12-11T16:55:00Z'),listRows:async()=>[...f.rows.values()],findRow:async id=>f.rows.get(id),hostNames:async()=>new Map([[allowed.id,'Synthetic host']])});
 await prepare(context,'owner',{...f,handle:request=>['list','detail'].includes(request.body.action)?monitor(request):f.handle(request)},net);
 await page.setViewportSize({width:360,height:800});await page.goto('/social-tournival');
 const section=page.getByRole('region',{name:'Tournament monitor'});
 await section.getByRole('button',{name:'Open tournament monitor'}).click();await section.getByRole('button',{name:'View progress'}).click();
 const medals=section.getByRole('region',{name:'Medal winners'}),roster=section.getByRole('region',{name:'Player roster'}),matches=section.getByRole('region',{name:'Match results'});
 await expect(medals).toBeVisible();for(const m of board.medals)await expect(medals).toContainText(m.names.join(' & '));
 await expect(roster.getByRole('listitem')).toHaveCount(9);await expect(roster).toContainText('Ivy');await expect(matches).toContainText(board.waves.at(-1).courts[0].teams[0].join(' & '));
 await expect(matches.getByText('Winner',{exact:true})).toHaveCount(13);
 await section.getByText('Qualification standings',{exact:true}).click();
 await expect(section.getByRole('table').getByRole('row')).toHaveCount(10);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
 expect(JSON.stringify([...f.rows])).toBe(before);expect(net).toEqual([]);
});

test('host history groups drafts and saved tournaments, confirms removal and preserves other events on mobile',async({page,context})=>{
 const f=makeSocialTrialFixture(),net=[],ask=(user,body)=>f.handle({user,body});
 await ask(owner,{action:'host_approval',email:allowed.email,decision:'approved'});
 const draft=(await ask(allowed,{action:'new_tournament',title:'Unused draft'})).body;
 const ready=(await ask(allowed,{action:'new_tournament',title:'Saved event'})).body;
 await ask(allowed,{action:'setup',event:ready.event,revision:0,settings:{...DEFAULT_SOCIAL,name:'Saved event'}});
 await prepare(context,'allowed',f,net);
 await page.setViewportSize({width:360,height:800});await page.goto('/social-tournival');
 const section=page.getByRole('region',{name:'Drafts',exact:true});
 const card=section.getByRole('article',{name:'Unused draft'});
 await expect(card.getByRole('link',{name:'Edit draft Unused draft'})).toBeVisible();
 await expect(card.getByRole('button',{name:'Discard',exact:true})).toBeVisible();
 page.once('dialog',d=>d.dismiss());await card.getByRole('button',{name:'Discard',exact:true}).click();
 await expect(card).toBeVisible();expect(f.rows.get(draft.event).revoked).toBe(false);
 page.once('dialog',d=>d.accept());await card.getByRole('button',{name:'Discard',exact:true}).click();
 await expect(card).toHaveCount(0);expect(f.rows.get(draft.event).revoked).toBe(true);
 const saved=page.getByRole('region',{name:'Resume saved tournament'}).getByRole('article',{name:'Saved event'});
 await expect(saved.getByRole('link',{name:'Resume Saved event'})).toBeVisible();
 await expect(page.getByRole('region',{name:'Completed',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
 page.once('dialog',d=>d.accept());await saved.getByRole('button',{name:'Delete',exact:true}).click();
 await expect(saved).toHaveCount(0);expect(f.rows.get(ready.event).revoked).toBe(true);
 await page.reload();await expect(page.getByText('No unused drafts.')).toBeVisible();
 expect(net).toEqual([]);
});

test('Social announcement priority defaults on, test is side-effect-free, host cues restore focus and followers stay silent',async({page,context,browser})=>{
 const f=makeSocialTrialFixture(),net=[];await prepare(context,'owner',f,net);
 await page.setViewportSize({width:360,height:800});
 const mockAudio=()=>{
  window.socialAudio=[];
  let type='playback';
  Object.defineProperty(navigator,'audioSession',{configurable:true,value:{get type(){return type},set type(value){type=value;window.socialAudio.push('focus:'+value);}}});
  Object.defineProperty(window,'Audio',{configurable:true,value:class{play(){window.socialAudio.push('media:play');return Promise.resolve();}pause(){window.socialAudio.push('media:stop');}removeAttribute(){}load(){}}});
  Object.defineProperty(window,'AudioContext',{configurable:true,value:class{currentTime=0;state='running';destination={};createOscillator(){return{frequency:{setValueAtTime(){}},connect(){},start(){window.socialAudio.push('beep');},stop(){}}}createGain(){return{gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}}}}});
  Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices:()=>[],cancel(){},resume(){},speak(u){window.socialAudio.push('speech:'+u.text);u.onend?.({});}}});
 };
 await page.addInitScript(mockAudio);
 await page.clock.install({time:new Date('2026-12-11T16:55:00Z')});
 await page.goto('/social-tournival');await page.getByRole('button',{name:'Start private rehearsal',exact:true}).click();
 await unseededDraw(page);await page.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 const preference=page.getByTestId('social-announcement-priority');
 await expect(preference).toBeChecked();
 const assertFocus=async value=>expect(await page.evaluate(()=>navigator.audioSession.type)).toBe(value);
 const testSound=page.getByRole('button',{name:'Test Full Announcement',exact:true});
 const before=JSON.stringify([...f.rows.values()]);
 await testSound.click();await assertFocus('transient');await page.clock.runFor(12600);
 await assertFocus('playback');
 await expect(testSound).toBeEnabled();
 expect(JSON.stringify([...f.rows.values()])).toBe(before);
 expect(await page.evaluate(()=>window.socialAudio.filter(x=>x.startsWith('speech:')))).toEqual(['speech:5','speech:4','speech:3','speech:2','speech:1','speech:Hand in your scores.']);
 await preference.uncheck();await page.reload();
 await page.getByRole('button',{name:'Continue to live scoring',exact:true}).click();
 await expect(preference).not.toBeChecked();
 await preference.check();await page.evaluate(()=>window.socialAudio=[]);
 // Synchronise the fictional fixture clock after the local-only sound check.
 f.advance(12600);
 await page.getByLabel('Next unstarted wave (minutes)').fill('2');
 await page.getByRole('button',{name:'Start this wave',exact:true}).click();
 await expect(page.getByText('Wave started on all listed courts.',{exact:true})).toBeVisible();
 await expect(testSound).toBeDisabled();await assertFocus('transient');
 await page.clock.runFor(2700);await assertFocus('playback');
 expect(await page.evaluate(()=>window.socialAudio.filter(x=>x.startsWith('speech:')))).toEqual(['speech:Start round.']);
 const follower=await browser.newContext();await prepare(follower,'owner',f,net);
 try{
  const other=await follower.newPage();await other.addInitScript(mockAudio);await other.clock.install({time:new Date('2026-12-11T16:55:15.300Z')});await other.goto(page.url());
  await expect(other.getByRole('timer')).toContainText('2 minutes on the courts');
  const player=await follower.newPage();await player.addInitScript(mockAudio);const playerPath=new URL(page.url()).pathname.replace('/host/','/player/');await player.goto(playerPath);
  await expect(player.getByTestId('social-announcement-priority')).toHaveCount(0);
  await expect(player.getByRole('button',{name:'Test Full Announcement',exact:true})).toHaveCount(0);
  await page.clock.runFor(119000);
  await expect(page.getByText('Time is up. Enter and save the scores.',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>window.socialAudio.filter(x=>x.startsWith('speech:')))).toEqual(['speech:Start round.','speech:5','speech:4','speech:3','speech:2','speech:1','speech:Hand in your scores.']);
  await page.clock.runFor(4000);await assertFocus('playback');
  await other.clock.runFor(125000);
  expect(await other.evaluate(()=>window.socialAudio)).toEqual([]);
  expect(await player.evaluate(()=>window.socialAudio)).toEqual([]);
 }finally{await follower.close();}
 expect(net).toEqual([]);
});
