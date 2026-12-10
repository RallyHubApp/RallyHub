import {test,expect} from '@playwright/test';
const row=(page,name)=>page.locator('article').filter({has:page.getByText(name,{exact:true})});
async function open(page,mode) {
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.goto('/e2e/tournivalHostHarness.html?'+mode);
 if(mode.startsWith('attendance')){
  await page.getByRole('button',{name:'Testing & Admin',exact:true}).click();
  await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
  await page.getByRole('button',{name:'Check in players',exact:true}).click();
 }else{
  await page.getByText('People & Access',{exact:true}).click();
  await page.getByRole('button',{name:'Check-in',exact:true}).click();
 }
}
test('live confirmed list is alphabetical, bulk is one action, cancellation and individual undo work',async({page})=>{
 await open(page,'bulk-live=1');
 await expect(page.locator('article .font-semibold').first()).toHaveText('Irene Example');
 expect((await page.locator('article .font-semibold').allTextContents()).slice(0,3)).toEqual(['Irene Example','Noel Example','Siobhán Example']);
 const bulk=page.getByRole('button',{name:'Check in all (2)',exact:true});
 page.once('dialog',d=>d.dismiss());await bulk.click();
 expect(await page.evaluate(()=>window.syntheticBulkCalls)).toEqual([]);
 page.once('dialog',d=>d.accept());await bulk.click();
 await expect(page.getByRole('button',{name:'All eligible players checked in'})).toBeDisabled();
 expect(await page.evaluate(()=>window.syntheticBulkCalls)).toEqual([{action:'tournival_check_in_all',registrationIds:['r1','r0'],tournamentId:'tournival-test'}]);
 await expect(row(page,'A Waitlist').getByRole('button',{name:'Check in',exact:true})).toHaveCount(0);
 await expect(row(page,'A Withdrawn').getByRole('button',{name:'Check in',exact:true})).toHaveCount(0);
 await row(page,'Noel Example').getByRole('button',{name:'Undo check-in'}).click();
 await expect(page.getByRole('button',{name:'Check in all (1)',exact:true})).toBeEnabled();
});
test('partial save reports exact count and leaves remaining names unchecked',async({page})=>{
 await open(page,'bulk-live=1&partial=1');
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Check in all (2)',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('1 of 2 check-ins confirmed');
 await expect(row(page,'Noel Example').getByRole('button',{name:'Undo check-in'})).toBeEnabled();
 await expect(row(page,'Siobhán Example').getByRole('button',{name:'Check in',exact:true})).toBeEnabled();
});
test('yellow updates attendance only with one rehearsal save',async({page})=>{
 await open(page,'attendance=1&bulk=1');
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Check in all (2)',exact:true}).click();
 await expect(page.getByRole('button',{name:'All eligible players checked in'})).toBeDisabled();
 const saved=await page.evaluate(()=>({calls:window.syntheticBulkCalls,all:window.syntheticCalls,record:JSON.parse(sessionStorage.getItem('synthetic-roster-record'))}));
 expect(saved.calls).toEqual([{action:'rehearsal_check_in_all',registrationIds:['r1','r0'],tournamentId:'tournival-test'}]);
 expect(saved.all.filter(a=>['tournival_check_in_all','update_tournival','set_tournival_player_publishing'].includes(a))).toEqual([]);
 const {state,rows}=JSON.parse(saved.record.payload_json);
 expect(saved.record.revision).toBe(15);
 expect(state.revision).toBe(14);
 expect(state.seedOrder).toEqual(Array.from({length:20},(_,i)=>'p'+i));
 expect(state.matches).toHaveLength(3);
 expect(state.actualStartedAt).toBeNull();
 expect(rows.filter(r=>r.checkedIn)).toHaveLength(20);
});
