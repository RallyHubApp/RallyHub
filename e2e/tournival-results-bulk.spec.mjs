import {test,expect} from '@playwright/test';
for(const width of [390,1280])test('final results are saved and partial email status is truthful — '+width+'px',async({page})=>{
 await page.route(/https?:\/\/(?!127\.0\.0\.1:5185)/,route=>route.abort());
 await page.setViewportSize({width,height:900});
 await page.goto('/e2e/tournivalThursdayHarness.html?results-mail');
 const final=page.locator('article').filter({hasText:'Court 1 · Final 1'});
 await final.getByRole('textbox',{name:'Pair 1 score',exact:true}).fill('11');
 await final.getByRole('textbox',{name:'Pair 2 score',exact:true}).fill('8');
 await final.getByRole('button',{name:'Save Score & End Match',exact:true}).click();
 await expect(page.getByTestId('tournival-podium')).toBeVisible();
 await expect(page.getByTestId('stage-evidence')).toHaveText('results');
 await expect.poll(()=>page.evaluate(()=>window.__resultsMailRequests?.length??0)).toBe(1);
 await page.evaluate(()=>window.__releaseResultsMail());
 const summary=page.locator('[data-sonner-toast]').filter({hasText:'Results saved. Email:'});
 await expect(summary).toContainText('5 accepted by sender, 1 queued, not sent, 13 not queued, 1 missing email.');
 await expect(summary).not.toContainText('delivered');
 await summary.getByRole('button',{name:'Communications Centre',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Tournival player communications'})).toBeVisible();
 await page.getByText('Communication history and delivery controls',{exact:true}).click();
 await expect(page.getByText('Synthetic Centre warning')).toBeVisible();
});

