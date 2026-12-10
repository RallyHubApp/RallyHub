import {test,expect} from '@playwright/test';

const started=()=>({live:true,spinIds:[],currentPrizeOperation:null,winners:[{
 playerId:'p15',operationId:'private-only',at:new Date(Date.now()-100000).toISOString(),
}]});
const award=()=>({playerId:'p1',operationId:'this-award',at:new Date(Date.now()-20000).toISOString(),
 revealAt:new Date(Date.now()-12000).toISOString()});

test('yellow post-final player gets rotating names promptly, current winner only, then medals',async({page})=>{
 await page.addInitScript(draw=>{window.__yellowPrize={draw}},started());
 await page.goto('/e2e/tournivalPublicHarness.html?kind=rehearsal-player&host-prize&medal-prize&acceptance=1');
 await expect(page.getByRole('heading',{name:'Live Spot Prize Draw'})).toBeVisible();
 await expect(page.getByText('Waiting for the host to draw the next prize')).toBeVisible();
 await page.evaluate(a=>{Object.assign(window.__yellowPrize.draw,
  {spinIds:['p1','p2','p3'],currentPrizeOperation:a.operationId,winners:[...window.__yellowPrize.draw.winners,a]})},award());
 const drum=page.getByRole('status').filter({hasText:'Names out of the hat · Prize 2'});
 await expect(drum.getByText('Drum spinning…',{exact:true})).toBeVisible({timeout:4200});
 await expect(drum.getByText('Test Player 3',{exact:true})).toBeVisible({timeout:1200});
 await expect(drum.getByText('Test Player 4',{exact:true})).toBeVisible({timeout:1200});
 expect(await page.evaluate(()=>window.__yellowPolls[1]-window.__yellowPolls[0])).toBeLessThan(4000);
 await expect(drum.getByText('Test Player 2',{exact:true})).toBeVisible({timeout:10500});
 await expect(drum.getByText('Drum spinning…',{exact:true})).toHaveCount(0,{timeout:10500});
 await expect(page.getByText('Test Player 16',{exact:true})).toHaveCount(0);
 await page.evaluate(()=>{window.__yellowPrize.draw.live=false});
 await expect(page.getByRole('heading',{name:'Live Spot Prize Draw'})).toHaveCount(0,{timeout:4200});
 await expect(page.getByRole('heading',{name:'Tournament results',exact:true})).toBeVisible();
});

test('the same yellow player route shows a prize on a break without switching away from play',async({page})=>{
 const w=award();
 await page.addInitScript(({draw,w})=>{window.__yellowPrize={stage:'live',draw:{...draw,
   spinIds:['p2','p3'],currentPrizeOperation:w.operationId,winners:[...draw.winners,w]}}},{draw:started(),w});
 await page.goto('/e2e/tournivalPublicHarness.html?kind=rehearsal-player&host-prize&acceptance=1');
 const notice=page.getByRole('complementary',{name:'Spot Prize update'});
 await expect(notice.getByText('Drum spinning…',{exact:true})).toBeVisible();
 await expect(notice.getByText('Test Player 3',{exact:true})).toBeVisible({timeout:1200});
 await expect(page.getByRole('heading',{name:'Live Spot Prize Draw'})).toHaveCount(0);
 await expect(notice.getByText('Test Player 16',{exact:true})).toHaveCount(0);
});
