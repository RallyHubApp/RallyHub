import {test,expect} from '@playwright/test';

test.beforeEach(async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
 await page.addInitScript(()=>{
  window.testRoundSpeech=[];
  window.testRoundCancels=0;
  window.testRoundBeeps=[];
  const original=AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator=function(){
   const tone=original.call(this); const start=tone.start.bind(tone);
   tone.start=at=>{window.testRoundBeeps.push(at);return start(at)};return tone;
  };
  window.speechSynthesis.cancel=()=>{window.testRoundCancels++;};
  window.speechSynthesis.speak=utterance=>window.testRoundSpeech.push(utterance.text);
 });
 await page.clock.install();
});

for(const mode of ['qualification','compass'])test('delegated '+mode+' one tap starts all four with one save and one spoken cue',async({page})=>{
 await page.setViewportSize({width:390,height:900});
 await page.goto('/e2e/tournivalPublicHarness.html?kind=host&timed-wave='+mode);
 const panel=page.getByRole('region',{name:'Tournival round timer'});
 const start=panel.getByTestId('tournival-start-round');
 await expect(start).toHaveText('Start Timer · 4 courts');
 await expect(panel.getByRole('button',{name:/^Start Timer/})).toHaveCount(1);
 await expect(page.getByRole('button',{name:'Start Match',exact:true})).toHaveCount(0);
 await start.click();
 await expect(panel.getByRole('status')).toContainText('Round started · 4 courts in play');
 await expect(start).toHaveCount(0);
 await expect(panel.getByRole('button',{name:'Pause Timer'})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.testRoundSpeech.filter(x=>x==='Start round.').length)).toBe(1);
 const saves=await page.evaluate(()=>window.hostWaveSaves);
 expect(saves).toHaveLength(1);
 expect(await page.evaluate(()=>window.testRoundBeeps.length)).toBe(3);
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
 await expect(start).toHaveText('Start Timer · 4 courts');
 await expect(panel.getByRole('button',{name:/^Start Timer/})).toHaveCount(1);
 await expect(page.getByRole('button',{name:'Start Match',exact:true})).toHaveCount(0);
 await panel.getByRole('button',{name:'Reset',exact:true}).click();
 await panel.getByRole('button',{name:'− 1 min',exact:true}).click();
 await start.click();
 await expect(panel.getByRole('status')).toContainText('Round started · 4 courts in play');
 await expect(panel.getByRole('button',{name:'Pause Timer'})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.testRoundSpeech.filter(x=>x==='Start round.').length)).toBe(1);
 const saves=await page.evaluate(()=>window.organiserWaveSaves);
 expect(saves).toHaveLength(1);
 expect(await page.evaluate(()=>window.testRoundBeeps.length)).toBe(3);
 expect(saves[0].matches.filter(m=>m.actualMatchStartedAt!=null)).toHaveLength(4);
 expect(saves[0].matches.every(m=>!m.result)).toBe(true);
});

test('the single shared start preserves the complete end cue',async({page})=>{
 await page.setViewportSize({width:384,height:824});
 await page.goto('/e2e/tournivalHostHarness.html?timed-organiser=1');
 const panel=page.getByRole('region',{name:'Tournival round timer'});
 for(let i=0;i<9;i++)await panel.getByRole('button',{name:'− 1 min',exact:true}).click();
 await panel.getByTestId('tournival-start-round').click();
 await expect(panel.getByRole('button',{name:'Pause Timer'})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.testRoundSpeech)).toEqual(['Start round.']);
 await page.clock.fastForward(56_000);
 await page.clock.runFor(4500);
 await expect(panel.getByTestId('kotc-timer-value')).toHaveText('00:00');
 expect((await page.evaluate(()=>window.testRoundSpeech)).slice(-6)).toEqual(['5','4','3','2','1','Hand in your scores.']);
 await expect(panel.getByRole('button',{name:/^Start Timer/})).toHaveCount(0);
});

test('background host poll asks for just changes and keeps the existing view on unchanged',async({page})=>{
 await page.goto('/e2e/tournivalPublicHarness.html?kind=host&timed-wave=qualification&conditional-poll=1');
 const panel=page.getByRole('region',{name:'Tournival round timer'});
 await expect(panel.getByTestId('tournival-start-round')).toBeVisible();
 await page.clock.runFor(7600);
 await expect.poll(()=>page.evaluate(()=>window.hostPreviewCalls.filter(x=>x.worker==='host'&&x.action==='get').at(-1)?.clientRevision)).toBe(1);
 await expect(panel.getByTestId('tournival-start-round')).toBeEnabled();
 expect(await page.evaluate(()=>window.hostWaveSaves)).toEqual([]);
});
