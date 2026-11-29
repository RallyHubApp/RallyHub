import {test,expect} from '@playwright/test';
test('submitted report prints; draft does not render',async({page})=>{
 await page.goto('/e2e/safetyPrintHarness.html?status=draft');
 await expect(page.getByRole('article')).toHaveCount(0);
 await page.goto('/e2e/safetyPrintHarness.html');
 await expect(page.getByText('Fictional confidential incident')).toBeVisible();
 await page.emulateMedia({media:'print'});
 await expect(page.getByText('Unrelated dashboard content')).toBeHidden();
 await expect(page.getByRole('article')).toBeVisible();
 const pdf=await page.pdf({path:'/tmp/safety-fictional-report.pdf',format:'A4'});
 expect(pdf.subarray(0,4).toString()).toBe('%PDF');
});
