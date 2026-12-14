import {test,expect} from '@playwright/test';

test.beforeEach(async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
 await page.addInitScript(()=>{
  window.testRoundSpeech=[];
  window.testRoundCancels=0;
  window.speechSynthesis.cancel=()=>{window.testRoundCancels++;};
  window.speechSynthesis.speak=utterance=>window.testRoundSpeech.push(utterance.text);
 });
 await page.clock.install();
});

test('handheld timed host can adjust and pause the shared clock, with no tournament writes',async({page})=>{
 await page.setViewportSize({width:390,height:900});
 await page.goto('/e2e/tournivalPublicHarness.html?kind=host');
 const panel=page.getByRole('region',{name:'Tournival round timer'});
 const clock=panel.getByTestId('kotc-timer-value');
 await expect(clock).toHaveText('10:00');
 await panel.getByRole('button',{name:'− 1 min'}).click();
 await expect(clock).toHaveText('09:00');
 await panel.getByRole('button',{name:'+ 1 min'}).click();
 await expect(clock).toHaveText('10:00');
 await panel.getByRole('button',{name:'Test speaker and spoken announcement'}).click();
 await page.clock.runFor(600);
 await expect.poll(()=>page.evaluate(()=>window.testRoundSpeech)).toContain('5, 4, 3, 2, 1. Hand in your scores.');
 await panel.getByRole('button',{name:'Start Timer',exact:true}).click();
 await expect(panel.getByRole('button',{name:'Pause Timer'})).toBeVisible();
 await panel.getByRole('button',{name:'− 1 min'}).click();
 await panel.getByRole('button',{name:'Pause Timer'}).click();
 await expect(panel.getByRole('button',{name:'Resume Timer'})).toBeVisible();
 const paused=await clock.innerText();
 await page.clock.runFor(2500);await expect(clock).toHaveText(paused);
 await panel.getByRole('button',{name:'Reset',exact:true}).click();
 await expect(clock).toHaveText('09:00');
 expect((await page.evaluate(()=>window.hostPreviewCalls)).every(c=>c.action==='get')).toBe(true);
});

test('organiser timed qualification shows the round clock and speaks the full five-count',async({page})=>{
 await page.goto('/e2e/tournivalHostHarness.html');
 await expect(page.getByText('Tournival Setup')).toBeVisible();
 await page.getByText('10-min timed').click();
 await page.getByRole('button',{name:'Confirm seed order',exact:true}).last().click();
 await page.getByRole('button',{name:'Prepare qualification draw',exact:true}).last().click();
 await page.getByRole('button',{name:'Live Scoring',exact:true}).click();
 const panel=page.getByRole('region',{name:'Tournival round timer'});
 const clock=panel.getByTestId('kotc-timer-value');
 await expect(clock).toHaveText('10:00');
 for(let i=0;i<9;i++)await panel.getByRole('button',{name:'− 1 min'}).click();
 await expect(clock).toHaveText('01:00');
 await panel.getByRole('button',{name:'Start Timer',exact:true}).click();
 await expect(panel.getByRole('button',{name:'Pause Timer'})).toBeVisible();
 const cancelsBefore=await page.evaluate(()=>window.testRoundCancels);
 // Skip the 5-second browser tick entirely. The full sequence must still be queued.
 await page.clock.fastForward(56_000);
 await page.clock.runFor(4_750);
 await expect(clock).toHaveText('00:00');
 expect((await page.evaluate(()=>window.testRoundSpeech)).slice(-6)).toEqual(['5','4','3','2','1','Hand in your scores.']);
 expect(await page.evaluate(()=>window.testRoundCancels)).toBe(cancelsBefore);
 await expect(page.getByRole('button',{name:'Live Scoring',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Start Timer',exact:true})).toBeVisible();
});

for(const mode of ['qualification','compass'])test('delegated '+mode+' one tap starts all four with one save and one spoken cue',async({page})=>{
 await page.setViewportSize({width:390,height:900});
 await page.goto('/e2e/tournivalPublicHarness.html?kind=host&timed-wave='+mode);
 const panel=page.getByRole('region',{name:'Tournival round timer'});
 const start=panel.getByTestId('tournival-start-round');
 await expect(start).toHaveText('Start Round · 4 courts');
 await expect(page.getByRole('button',{name:'Start Match',exact:true})).toHaveCount(0);
 await start.click();
 await expect(start).toHaveText('Round started · 4 courts in play');
 await expect(start).toHaveClass(/bg-emerald-100/);
 await expect(start).toBeDisabled();
 await expect(panel.getByRole('button',{name:'Pause Timer'})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.testRoundSpeech.filter(x=>x==='Starting round.').length)).toBe(1);
 const saves=await page.evaluate(()=>window.hostWaveSaves);
 expect(saves).toHaveLength(1);
 const started=(mode==='compass'?saves[0].knockoutState.bracket:saves[0].matches).filter(m=>m.actualMatchStartedAt!=null);
 expect(started).toHaveLength(4);
 expect(new Set(started.map(m=>m.actualMatchStartedAt)).size).toBe(1);
 expect(started.every(m=>!m.result)).toBe(true);
});

test('one-tap round start stays unavailable until organiser commences',async({page})=>{
 await page.goto('/e2e/tournivalPublicHarness.html?kind=host&timed-wave=not-started');
 await expect(page.getByTestId('tournival-start-round')).toBeDisabled();
 await expect(page.getByText('Waiting for the organiser to commence play')).toBeVisible();
 expect(await page.evaluate(()=>window.hostWaveSaves.length)).toBe(0);
});

test('organiser can test and reset locally, then one tap commits and starts the clock',async({page})=>{
 await page.goto('/e2e/tournivalHostHarness.html?timed-organiser=1');
 const panel=page.getByRole('region',{name:'Tournival round timer'});
 const start=panel.getByTestId('tournival-start-round');
 await expect(start).toHaveText('Start Round · 4 courts');
 await expect(page.getByRole('button',{name:'Start Match',exact:true})).toHaveCount(0);
 await panel.getByRole('button',{name:'Reset',exact:true}).click();
 await panel.getByRole('button',{name:'− 1 min',exact:true}).click();
 await start.click();
 await expect(start).toHaveText('Round started · 4 courts in play');
 await expect(panel.getByRole('button',{name:'Pause Timer'})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.testRoundSpeech.filter(x=>x==='Starting round.').length)).toBe(1);
 const saves=await page.evaluate(()=>window.organiserWaveSaves);
 expect(saves).toHaveLength(1);
 expect(saves[0].matches.filter(m=>m.actualMatchStartedAt!=null)).toHaveLength(4);
 expect(saves[0].matches.every(m=>!m.result)).toBe(true);
});
