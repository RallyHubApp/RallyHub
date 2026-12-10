import {test,expect} from '@playwright/test';
const setup=async(page,query='')=>{
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.clock.install({time:new Date('2026-12-10T20:00:00Z')});
 await page.goto('/e2e/tournivalRecoveryHarness.html'+query);
};
const score=async page=>{
 const c=page.getByTestId('court-1');
 await c.getByRole('textbox',{name:'A score first'}).fill('11');
 await c.getByRole('textbox',{name:'B score first'}).fill('6');
 await c.getByRole('button',{name:'Save Score & End Match'}).click();
 await expect(page.getByRole('heading',{name:'Completed results · 1'})).toBeVisible();
};
const saves=page=>page.evaluate(()=>window.recoveryHarnessSaves);
test('visible countdown ends, restores eligibility, then allocates once without a page refresh',async({page})=>{
 await page.setViewportSize({width:390,height:900});await setup(page,'?delegated=1');await score(page);
 const breakTimer=page.getByTestId('upcoming-match').filter({hasText:'Round 2 · Match 1'}).getByRole('timer',{name:'Player break'});
 await expect(breakTimer).toBeVisible();
 await expect(page.getByTestId('court-1')).toContainText('PLAYER BREAK');
 await expect(page.getByText('Unavailable or late: Hugh Example')).toBeVisible();
 await expect(page.getByRole('button',{name:'Call now (override break)',exact:true})).toHaveCount(1);
 await page.clock.runFor(2500);
 await expect(breakTimer).toHaveText(/1:5[6-8]/);
 expect(await saves(page)).toHaveLength(1);
 await page.clock.fastForward(120001);
 await expect(page.getByTestId('court-1')).toContainText('AWAITING START');
 await expect(page.getByTestId('court-1')).toContainText('Alex Example');
 await expect(breakTimer).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Call now (override break)',exact:true})).toHaveCount(0);
 const done=await saves(page);expect(done).toHaveLength(2);expect(done[1].results).toEqual(done[0].results);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});
test('host can override the next break without changing the saved score or starting the match clock',async({page})=>{
 await page.setViewportSize({width:1280,height:850});await setup(page);await score(page);
 await page.getByRole('button',{name:'Call now (override break)',exact:true}).click();
 await expect(page.getByTestId('court-1').getByRole('button',{name:'Start Match',exact:true})).toBeVisible();
 const done=await saves(page);expect(done).toHaveLength(2);
 expect(done[1].matches.find(m=>m.id==='next')).toMatchObject({court:1,actualMatchStartedAt:null});
 expect(done[1].matches.find(m=>m.id==='late')).toEqual(done[0].matches.find(m=>m.id==='late'));
 expect(done[1].results).toEqual(done[0].results);
});
test('knockout countdown is advisory and preserves semi-final results when started early',async({page})=>{
 await setup(page,'?knockout=1');
 const gold=page.locator('article').filter({hasText:'Court 1 · Gold final'});
 const bronze=page.locator('article').filter({hasText:'Court 2 · Bronze play-off'});
 await expect(gold.getByRole('timer',{name:'Player break'})).toBeVisible();
 await expect(bronze.getByRole('timer',{name:'Player break'})).toBeVisible();
 await gold.getByRole('button',{name:'Start now (override break)'}).click();
 await expect(gold).toContainText('IN PLAY');await expect(gold.getByRole('timer',{name:'Player break'})).toHaveCount(0);
 await expect(bronze.getByRole('timer',{name:'Player break'})).toBeVisible();
 const [done]=await saves(page);expect(done.knockoutState.bracket[0].result).toEqual({scoreA:11,scoreB:8,winner:'A'});
 expect(done.knockoutState.bracket[2].actualMatchStartedAt).toBeUndefined();
 await page.clock.fastForward(121000);
 await expect(bronze.getByRole('button',{name:'Start Match',exact:true})).toBeVisible();
});

