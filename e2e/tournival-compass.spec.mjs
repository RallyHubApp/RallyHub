import {test,expect} from '@playwright/test';

test('Compass is opt-in in Setup and all four courts keep playing through placement',async({page})=>{
 await page.setViewportSize({width:390,height:900});
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.goto('/e2e/tournivalCompassHarness.html');
 await expect(page.getByTestId('saved-format')).toHaveText('standard');
 await page.getByRole('combobox',{name:'Playoff format'}).click();
 await page.getByRole('option',{name:'Compass · everyone keeps playing'}).click();
 await expect(page.getByLabel('Compass format')).toContainText('Plate semis');
 await expect(page.getByText('Compass playoffs (12 matches)',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Save Setup',exact:true}).click();
 await expect(page.getByTestId('saved-format')).toHaveText('compass');
 await page.getByRole('button',{name:'Open synthetic Compass bracket'}).click();
 const host=page.getByRole('region',{name:'Organiser courts'});
 const player=page.getByRole('region',{name:'Player link'});
 const start=()=>host.getByRole('button',{name:'Start Match',exact:true});
 const started=()=>host.getByRole('button',{name:'Start now (override break)',exact:true});
 const scoring=()=>host.locator('article').filter({has:page.getByRole('button',{name:'Save Score & End Match',exact:true})});
 const play=async (limit=4,firstLoses=false)=>{
  await expect(start().or(started())).toHaveCount(4);
  for(let i=0;i<4;i++){await start().or(started()).first().click();}
  for(let i=0;i<limit;i++){
   const court=scoring().first();
   await court.getByRole('textbox',{name:'Pair 1 score',exact:true}).fill(firstLoses&&i===0?'5':'9');
   await court.getByRole('textbox',{name:'Pair 2 score',exact:true}).fill(firstLoses&&i===0?'9':'5');
   await court.getByRole('button',{name:'Save Score & End Match',exact:true}).click();
  }
 };
 await play(4,true);
 await expect(host.getByText('Court 3 · Plate semi-final 1',{exact:true})).toBeVisible();
 await expect(player.getByText('Plate semi-final 1',{exact:true})).toBeVisible();
 await page.setViewportSize({width:1280,height:900});
 const semi=host.getByLabel('Compass semi-final courts');
 const cup=semi.locator('header[data-compass-path="cup"]'),plate=semi.locator('header[data-compass-path="plate"]');
 await expect(cup).toHaveCount(2);await expect(plate).toHaveCount(2);
 await expect(cup.first()).toHaveClass(/bg-emerald-800/);
 await expect(plate.first()).toHaveClass(/bg-violet-800/);
 await expect(cup.first()).toContainText('Court 1 · Cup semi-final 1');
 await expect(plate.first()).toContainText('Court 3 · Plate semi-final 1');
 const [c1,c2,p1,p2]=await Promise.all([cup.nth(0).boundingBox(),cup.nth(1).boundingBox(),plate.nth(0).boundingBox(),plate.nth(1).boundingBox()]);
 expect(Math.abs(c1.y-c2.y)).toBeLessThan(3);expect(Math.abs(p1.y-p2.y)).toBeLessThan(3);
 expect(p1.y).toBeGreaterThan(c1.y+c1.height);expect(c2.x).toBeGreaterThan(c1.x);expect(p2.x).toBeGreaterThan(p1.x);
 await page.setViewportSize({width:390,height:900});
 await play();
 await expect(host.getByRole('heading',{name:'5th/6th playoff'}).or(host.locator('section > p').getByText('5th/6th playoff',{exact:true}))).toBeVisible();
 await play(2);
 await expect(player.getByTestId('player-phase')).toHaveText('knockout');
 for(let i=0;i<2;i++){
  const court=scoring().first();
  await court.getByRole('textbox',{name:'Pair 1 score',exact:true}).fill('9');
  await court.getByRole('textbox',{name:'Pair 2 score',exact:true}).fill('5');
  await court.getByRole('button',{name:'Save Score & End Match',exact:true}).click();
 }
 await expect(player.getByTestId('player-phase')).toHaveText('results');
 await expect(player.getByText('Placement matches · 4/4 confirmed',{exact:true})).toBeVisible();
});
