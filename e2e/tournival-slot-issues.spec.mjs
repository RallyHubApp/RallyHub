import {test,expect} from '@playwright/test';
async function open(page,suffix=''){
 await page.route(/https?:\/\/(?!127\.0\.0\.1:5185)/,r=>r.abort());
 await page.goto('/e2e/tournivalSlotIssueHarness.html'+suffix);
}
test('exact opponent slots are labelled in both rounds and the advisory does not block saving',async({page})=>{
 await open(page);
 for(const n of [1,2]){
  const round=page.getByRole('region',{name:'Qualification round '+n,exact:true});
  await expect(round.getByTestId('tournival-slot-0:A:0')).toHaveAttribute('data-draw-issue','advisory');
  await expect(round.getByTestId('tournival-slot-0:A:0')).toContainText('Repeated opponent');
  await expect(round.getByTestId('tournival-slot-0:B:0')).toHaveAttribute('data-draw-issue','advisory');
  await expect(round.getByTestId(n===1?'tournival-slot-1:A:0':'tournival-slot-0:A:1')).not.toHaveAttribute('data-draw-issue',/./);
 }
 await expect(page.getByRole('button',{name:'Validate & save draw'})).toBeEnabled();
});
test('duplicate player is marked on both affected courts on a phone',async({page})=>{
 await page.setViewportSize({width:390,height:900});
 await open(page,'?duplicate');
 const round=page.getByRole('region',{name:'Qualification round 2',exact:true});
 for(const id of ['0:A:0','1:A:0']){
  await expect(round.getByTestId('tournival-slot-'+id)).toHaveAttribute('data-draw-issue','error');
  await expect(round.getByTestId('tournival-slot-'+id)).toContainText('Player appears twice in this round');
 }
 await expect(page.getByRole('button',{name:'Validate & save draw'})).toBeDisabled();
});
