import {test,expect} from '@playwright/test';

async function open(page){
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.goto('/e2e/tournivalHostHarness.html?roster-add=1');
}
const people=page=>page.getByText('People & Access',{exact:true});
const checkin=page=>page.getByRole('button',{name:'Check-in',exact:true});
const register=page=>page.getByRole('button',{name:'Confirm registration',exact:true});
async function choose(page,id){
 await page.getByLabel('Search existing player').fill('Tester');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 await expect(page.getByLabel('Select player').locator('option')).toHaveText(['Select player','Aisling Tester — aisling@example.invalid','Zoe Tester — zoe@example.invalid']);
 await page.getByLabel('Select player').selectOption(id);
}
test('Roster and Check-in use the same add form and a single registration',async({page})=>{
 await open(page);
 await people(page).click();
 await page.getByRole('button',{name:'Roster Management',exact:true}).click();
 await page.locator('select').first().selectOption('add');
 await choose(page,'a-example');
 await register(page).click();
 await expect(page.getByRole('status')).toContainText('Player added to the roster and Check-in.');
 await people(page).click();
 await checkin(page).click();
 await expect(page.getByText('2 registered',{exact:true})).toBeVisible();
 await expect(page.getByText(/17 places left|Registration cap: 32/)).toHaveCount(0);
 const row=page.locator('article').filter({hasText:'Aisling Tester'});
 await expect(row).toHaveCount(1);
 await expect(row.getByText('Not checked in',{exact:true})).toBeVisible();
 await expect(row.getByRole('button',{name:'Check in',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Add Player',exact:true}).click();
 await choose(page,'z-example');
 await register(page).click();
 await expect(page.getByText('3 registered',{exact:true})).toBeVisible();
 await expect(page.locator('article').filter({hasText:'Zoe Tester'}).getByText('Not checked in',{exact:true})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.syntheticRosterAdds)).toEqual([
  {action:'tournival_manual_add',tournamentId:'tournival-test',playerId:'a-example',paymentMode:'complimentary'},
  {action:'tournival_manual_add',tournamentId:'tournival-test',playerId:'z-example',paymentMode:'complimentary'}
 ]);
});
test('Players uses the same registration rather than creating duplicate club profiles',async({page})=>{
 await open(page);
 await people(page).click();
 await page.getByRole('button',{name:'Players (1)',exact:true}).click();
 await choose(page,'a-example');
 await register(page).click();
 await expect(page.getByRole('status')).toContainText('Player added to the roster and Check-in.');
 await people(page).click();
 await checkin(page).click();
 await expect(page.locator('article').filter({hasText:'Aisling Tester'})).toHaveCount(1);
});
