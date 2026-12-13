import {test,expect} from '@playwright/test';
const local='http://127.0.0.1:5185';
const sandboxOnly=page=>page.route(/https?:\/\/(?!127\.0\.0\.1:5185)/,route=>route.abort());

for(const width of [390,1280])test(`compact prize draw, repeat prize and return to match control at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:820});
 await sandboxOnly(page);
 await page.goto(local+'/e2e/tournivalThursdayHarness.html?prizes');
 const matchNav=page.getByLabel('Match day controls');
 await matchNav.getByRole('button',{name:'Prize Draw',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Spot Prize Draw'})).toBeInViewport();
 await expect(page.getByTestId('tournival-host-controls')).toHaveCount(0);
 const commands=page.getByRole('group',{name:'Spot prize actions'});
 await expect(commands.getByRole('button',{name:'Save eligibility'})).toBeVisible();
 await expect(page.getByRole('checkbox').first()).not.toBeVisible();
 await commands.getByRole('button',{name:'Start Live Prize Draw'}).click();
 await commands.getByRole('button',{name:'Draw Prize 1',exact:true}).click();
 const drum=page.getByTestId('spot-prize-drum-name');
 await expect(drum).toHaveText(/\w{2,}/);
 const firstName=await drum.textContent();
 await expect(drum).not.toHaveText(firstName);
 await page.getByRole('button',{name:'Reveal winner now'}).click();
 const first=page.getByText('Names out of the hat · Prize 1',{exact:true});
 await expect(first).toBeInViewport();
 expect(await first.evaluate(el=>el.getBoundingClientRect().top)).toBeLessThan(await page.getByTestId('spot-prize-eligibility').evaluate(el=>el.getBoundingClientRect().top));
 await commands.getByRole('button',{name:'End Prize Draw',exact:true}).click();
 await expect(commands.getByRole('button',{name:'Draw Prize 2'})).toBeInViewport();
 await commands.getByRole('button',{name:'Draw Prize 2'}).click();
 await page.getByRole('button',{name:'Reveal winner now'}).click();
 await expect(page.getByText('Names out of the hat · Prize 2',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'End Draw & Return'}).click();
 await expect(page.getByTestId('tournival-podium')).toBeVisible();
 await expect(matchNav.getByRole('button',{name:'Prize Draw',exact:true})).toBeVisible();
 await matchNav.getByRole('button',{name:'Prize Draw',exact:true}).click();
 await expect(commands.getByRole('button',{name:'Draw Prize 3'})).toBeVisible();
 await expect(commands.getByRole('button',{name:'Start Live Prize Draw'})).toBeVisible();
});

test('handheld rehearsal host sees a prize without losing the knockout view',async({page})=>{
 await page.setViewportSize({width:390,height:820});
 await sandboxOnly(page);
 await page.goto(local+'/e2e/tournivalPublicHarness.html?kind=rehearsal-host&host-prize');
 await expect(page.getByText('Quarter-Finals',{exact:true})).toBeVisible();
 await page.evaluate(()=>window.__setHostPrize({live:true,winners:[{playerId:'p1',revealAt:new Date(Date.now()-1000).toISOString()}]}));
 await expect(page.getByLabel('Spot Prize update')).toContainText('Prize 1: Test Player 2',{timeout:21000});
 await expect(page.getByLabel('Spot Prize update')).toBeInViewport();
 await expect(page.getByText('Quarter-Finals',{exact:true})).toBeVisible();
 await page.evaluate(()=>window.__setHostPrize({live:false,winners:[{playerId:'p1'}]}));
 await page.getByRole('button',{name:'Refresh authoritative scores'}).click();
 await expect(page.getByLabel('Spot Prize update')).toHaveCount(0);
 await expect(page.getByText('Quarter-Finals',{exact:true})).toBeVisible();
});
test('start at 20 saved qualifiers, draw a prize, play the eight knockout matches, then draw again',async({page})=>{
 test.setTimeout(80000);
 await page.setViewportSize({width:1280,height:900});
 await sandboxOnly(page);
 page.on('dialog',dialog=>dialog.accept());
 await page.goto(local+'/e2e/tournivalThursdayHarness.html?prizes=early');
 const nav=page.getByLabel('Match day controls');
 const commands=page.getByRole('group',{name:'Spot prize actions'});
 await expect(page.getByTestId('qual-count')).toHaveText('20');
 await expect(page.getByTestId('stage-evidence')).toHaveText('live');
 await nav.getByRole('button',{name:'Standings',exact:true}).click();
 await nav.getByRole('button',{name:'Prize Draw',exact:true}).click();
 await expect(commands.getByText('20 in the hat · 0 prizes drawn',{exact:true})).toBeVisible();
 await commands.getByRole('button',{name:'Draw Prize 1',exact:true}).click();
 await page.getByRole('button',{name:'Reveal winner now'}).click();
 const firstPrize=await page.getByText('Names out of the hat · Prize 1',{exact:true}).locator('..').innerText();
 await page.getByRole('button',{name:'Back to Tournament (leave draw on screen)',exact:true}).click();
 await expect(page.getByTestId('qual-count')).toHaveText('20');
 await expect(page.getByTestId('stage-evidence')).toHaveText('live');
 await page.getByRole('button',{name:'Preview knockout draw',exact:true}).click();
 await expect(page.getByTestId('tournival-whole-court-4')).toBeVisible();
 const court1=page.getByTestId('tournival-whole-court-1');
 const players=court1.locator('button[data-testid^="tournival-slot-"]');
 await players.nth(0).click();await players.nth(2).click();
 const updated=await players.allTextContents();
 await nav.getByRole('button',{name:'Prize Draw',exact:true}).click();
 await expect(commands.getByRole('button',{name:'Pause Prize Draw',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Pause Draw & Return'}).click();
 await expect(court1).toBeVisible();
 expect(await players.allTextContents()).toEqual(updated);
 await page.getByRole('button',{name:'Undo last change'}).click();
 await page.getByRole('button',{name:'Confirm and lock knockout draw',exact:true}).click();
 await expect(page.getByTestId('stage-evidence')).toHaveText('knockout');
 for(let i=0;i<8;i++){
  await page.getByRole('button',{name:'Start Match',exact:true}).first().click();
  const active=page.locator('article').filter({has:page.getByRole('button',{name:'Save Score & End Match',exact:true})}).first();
  await active.getByRole('textbox',{name:'Pair 1 score',exact:true}).fill('11');
  await active.getByRole('textbox',{name:'Pair 2 score',exact:true}).fill('8');
  await active.getByRole('button',{name:'Save Score & End Match',exact:true}).click();
  await expect(page.getByTestId('cup-count')).toHaveText(String(i+1));
 }
 await expect(page.getByTestId('stage-evidence')).toHaveText('results');
 await expect(page.getByTestId('tournival-podium')).toBeVisible();
 await nav.getByRole('button',{name:'Prize Draw',exact:true}).click();
 expect(await page.getByText('Names out of the hat · Prize 1',{exact:true}).locator('..').innerText()).toBe(firstPrize);
 await commands.getByRole('button',{name:'Draw Prize 2'}).click();
 await page.getByRole('button',{name:'Reveal winner now'}).click();
 await page.getByRole('button',{name:'End Draw & Return'}).click();
 await expect(page.getByTestId('tournival-podium')).toBeVisible();
 await expect(page.getByTestId('prize-count')).toHaveText('2');
 await expect(page.getByTestId('qual-count')).toHaveText('20');
});

test('secondary tools use one detail card, with match-day buttons still visible',async({page})=>{
 await page.setViewportSize({width:390,height:820});
 await sandboxOnly(page);
 await page.goto(local+'/e2e/tournivalThursdayHarness.html?prizes=early');
 const tools=page.getByTestId('secondary-host-tools');
 await expect(page.getByLabel('Match day controls').getByRole('button',{name:'Prize Draw',exact:true})).toBeVisible();
 await tools.getByRole('button',{name:'People & Access',exact:true}).click();
 await expect(tools.getByRole('button',{name:'Roster Management'})).toBeVisible();
 await tools.getByRole('button',{name:'Displays & Reports',exact:true}).click();
 await expect(tools.getByRole('button',{name:'Roster Management'})).toHaveCount(0);
 await expect(tools.getByRole('button',{name:'Player Link Preview'})).toBeVisible();
 await tools.getByRole('button',{name:'Displays & Reports',exact:true}).click();
 await expect(tools.getByRole('button',{name:'Player Link Preview'})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('redraw absent winner keeps the prize number and records it for organiser only',async({page})=>{
 await page.setViewportSize({width:1280,height:840});
 await sandboxOnly(page);
 page.on('dialog',dialog=>dialog.accept());
 await page.goto(local+'/e2e/tournivalThursdayHarness.html?prizes');
 await page.getByLabel('Match day controls').getByRole('button',{name:'Prize Draw',exact:true}).click();
 const commands=page.getByRole('group',{name:'Spot prize actions'});
 await commands.getByRole('button',{name:'Draw Prize 1',exact:true}).click();
 await page.getByRole('button',{name:'Reveal winner now'}).click();
 const card=page.getByText('Names out of the hat · Prize 1',{exact:true}).locator('..');
 const before=await card.innerText();
 await commands.getByRole('button',{name:'Redraw (winner absent)',exact:true}).click();
 await page.getByRole('button',{name:'Reveal winner now'}).click();
 await expect(page.getByTestId('prize-count')).toHaveText('1');
 expect(await card.innerText()).not.toBe(before);
 await page.locator('summary').filter({hasText:'Prize Winners'}).click();
 await expect(page.getByText('Redrawn because absent',{exact:true})).toBeVisible();
 await expect(commands.getByRole('button',{name:'Draw Prize 2',exact:true})).toBeVisible();
});

for(const fault of ['conflict','hang'])test(`Prize 9 saved but response ${fault}: recover it once and draw Prize 10`,async({page})=>{
 await page.setViewportSize({width:1280,height:840});
 await sandboxOnly(page);
 await page.addInitScript(mode=>{
  window.__prizeFault=mode;
  window.__rallyhubThursdayFixture=Array.from({length:24},(_,i)=>'seed-'+(i+1));
 },fault);
 if(fault==='hang')await page.clock.install();
 await page.goto(local+'/e2e/tournivalThursdayHarness.html?prizes=fault');
 const nav=page.getByLabel('Match day controls');
 const commands=page.getByRole('group',{name:'Spot prize actions'});
 await nav.getByRole('button',{name:'Prize Draw',exact:true}).click();
 await expect(page.getByTestId('prize-count')).toHaveText('8');
 await commands.getByRole('button',{name:'Draw Prize 9',exact:true}).click();
 await expect(page.getByTestId('prize-count')).toHaveText('9');
 if(fault==='hang')await page.clock.fastForward(12100);
 await expect(commands.getByRole('button',{name:'Recover pending draw',exact:true})).toBeEnabled();
 // Even if connectivity is gone, the organiser isn't trapped in the drawer.
 await page.getByRole('button',{name:'Return to Match Control',exact:true}).click();
 await expect(page.getByTestId('tournival-podium')).toBeVisible();
 await nav.getByRole('button',{name:'Prize Draw',exact:true}).click();
 await commands.getByRole('button',{name:'Recover pending draw',exact:true}).click();
 await expect(commands.getByRole('button',{name:'Draw Prize 10',exact:true})).toBeEnabled();
 await expect(page.getByTestId('prize-count')).toHaveText('9');
 await expect(commands.getByText('9 in the hat · 9 prizes drawn',{exact:true})).toBeVisible();
 await commands.getByRole('button',{name:'Draw Prize 10',exact:true}).click();
 await page.getByRole('button',{name:'Reveal winner now'}).click();
 await expect(page.getByTestId('prize-count')).toHaveText('10');
 await page.getByRole('button',{name:'End Draw & Return',exact:true}).click();
 await expect(page.getByTestId('tournival-podium')).toBeVisible();
});

test('organiser music is off by default, can be enabled and muted from the desktop',async({page})=>{
 await sandboxOnly(page);
 await page.addInitScript(()=>{
  window.__prizeNotes=0;
  window.AudioContext=class {
   currentTime=0; state='running';destination={};
   createOscillator(){return {frequency:{},connect(){},start(){window.__prizeNotes++},stop(){}}}
   createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}}}
   close(){return Promise.resolve()}
  };
 });
 await page.goto(local+'/e2e/tournivalThursdayHarness.html?prizes');
 await page.getByLabel('Match day controls').getByRole('button',{name:'Prize Draw',exact:true}).click();
 await page.getByRole('button',{name:'Start Live Prize Draw'}).click();
 const enable=page.getByRole('button',{name:'Enable draw sound'});
 await expect(enable).toHaveAttribute('aria-pressed','false');
 await enable.click();
 await page.getByRole('button',{name:'Draw Prize 1',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.__prizeNotes)).toBeGreaterThan(0);
 await page.getByRole('button',{name:'Mute draw sound'}).click();
 const before=await page.evaluate(()=>window.__prizeNotes);
 await page.getByRole('button',{name:'Reveal winner now'}).click();
 await expect(page.getByTestId('spot-prize-winner')).toBeVisible();
 expect(await page.evaluate(()=>window.__prizeNotes)).toBe(before);
});
