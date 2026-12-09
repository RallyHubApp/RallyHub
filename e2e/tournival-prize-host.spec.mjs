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
 await expect(page.getByText('FINAL MEDAL WINNERS',{exact:true})).toBeVisible();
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
 await expect(page.getByLabel('Spot Prize update')).toContainText('Prize 1: Test Player 2',{timeout:14000});
 await expect(page.getByLabel('Spot Prize update')).toBeInViewport();
 await expect(page.getByText('Quarter-Finals',{exact:true})).toBeVisible();
 await page.evaluate(()=>window.__setHostPrize({live:false,winners:[{playerId:'p1'}]}));
 await page.getByRole('button',{name:'Refresh authoritative scores'}).click();
 await expect(page.getByLabel('Spot Prize update')).toHaveCount(0);
 await expect(page.getByText('Quarter-Finals',{exact:true})).toBeVisible();
});