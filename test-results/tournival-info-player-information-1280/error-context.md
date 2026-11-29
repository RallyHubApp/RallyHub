# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tournival-info.spec.mjs >> player information 1280
- Location: e2e/tournival-info.spec.mjs:2:32

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Payment: paid')
Expected: visible
Timeout: 6000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('Payment: paid') with timeout 6000ms
  - waiting for getByText('Payment: paid')

```

# Test source

```ts
  1  | import {test,expect} from '@playwright/test';
  2  | for(const width of [390,1280]) test('player information '+width,async({page})=>{
  3  |  await page.setViewportSize({width,height:844});
  4  |  await page.goto('/e2e/tournivalPublicHarness.html?kind=player');
> 5  |  await expect(page.getByText('Payment: paid')).toBeVisible();
     |                                                ^ Error: expect(locator).toBeVisible() failed
  6  |  await page.getByRole('button',{name:'Event Info',exact:true}).click();
  7  |  await expect(page.getByText('No ball is worth a fall.',{exact:true})).toBeVisible();
  8  |  await page.getByRole('button',{name:'Venue & Contact',exact:true}).click();
  9  |  await expect(page.getByText('Simulation Hall',{exact:true})).toBeVisible();
  10 |  await page.getByRole('button',{name:'Fixtures',exact:true}).click();
  11 |  await expect(page.getByText('8–5')).toBeVisible();
  12 | });
  13 | 
```