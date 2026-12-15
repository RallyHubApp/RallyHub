import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
});
test('existing Yellow delegated route uses single four-court Start Timer and only rehearsal write',async({page})=>{
 await page.goto('/e2e/tournivalPublicHarness.html?kind=rehearsal-host&timed-wave=qualification&yellow-matchday');
 const start=page.getByTestId('tournival-start-round');
 await expect(start).toHaveText('Start Timer · 4 courts');
 await expect(page.getByTestId('kotc-timer-start')).toHaveCount(0);
 await start.click();
 await expect(page.getByRole('status')).toContainText('Round started · 4 courts in play');
 const evidence=await page.evaluate(()=>({calls:window.hostPreviewCalls,saves:window.hostWaveSaves}));
 expect(evidence.saves).toHaveLength(1);
 expect(evidence.saves[0].matches.filter(m=>m.actualMatchStartedAt)).toHaveLength(4);
 expect(evidence.calls.some(x=>x.action==='rehearsal_host_save')).toBe(true);
 expect(evidence.calls.some(x=>x.action==='save'||x.action==='update_tournival')).toBe(false);
});
test('Red delegated route ignores Yellow-shaped query and retains old two controls',async({page})=>{
 await page.goto('/e2e/tournivalPublicHarness.html?kind=host&timed-wave=qualification&yellow-matchday');
 const timer=page.getByRole('region',{name:'Tournival round timer'});
 await expect(timer.getByTestId('tournival-start-round')).toHaveText('Start Round · 4 courts');
 await expect(timer.getByTestId('kotc-timer-start')).toBeVisible();
 expect(await page.evaluate(()=>window.hostWaveSaves)).toEqual([]);
});
