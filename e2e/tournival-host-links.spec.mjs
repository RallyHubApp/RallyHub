import {test,expect} from '@playwright/test';
const organiserOnly=page=>page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
for(const phase of ['setup','prepared','live','knockout','completed']){
 test('direct host management stays available and scoped in '+phase,async({page})=>{
  await organiserOnly(page);
  await page.goto('/e2e/tournivalHostHarness.html?host-links='+phase);
  const state=page.getByTestId('host-pack-sporting-state');
  const before=await state.textContent();
  await page.getByRole('button',{name:'Manage Hosts',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Manage Hosts',exact:true})).toBeVisible();
  expect(await page.getByRole('checkbox').allTextContents()).toEqual(['','']);
  await page.getByRole('checkbox',{name:'Riley Host'}).check();
  await page.getByRole('button',{name:'Appoint hosts (1)',exact:true}).click();
  await expect(page.getByText('Riley Host — Active')).toBeVisible();
  page.once('dialog',d=>d.accept());
  await page.getByRole('button',{name:'Revoke',exact:true}).click();
  await expect(page.getByText('Riley Host — Revoked')).toBeVisible();
  await expect(state).toHaveText(before);
  const calls=await page.evaluate(()=>window.hostPackCalls);
  expect(calls.filter(a=>a==='appoint_tournival_host'||a==='revoke_tournival_host_links')).toEqual(['appoint_tournival_host','revoke_tournival_host_links']);
  expect(calls.every(a=>['tournival_host_candidates','list_tournival_host_links','appoint_tournival_host','revoke_tournival_host_links'].includes(a))).toBe(true);
 });
}
test('Displays & Reports previews without granting access and copies only the sign-in link',async({page,context})=>{
 await organiserOnly(page);
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 await page.goto('/e2e/tournivalHostHarness.html?host-links=prepared');
 await page.getByRole('button',{name:'Displays & Reports',exact:true}).click();
 const panel=page.getByRole('region',{name:'Displays & Reports tools'});
 const preview=panel.getByRole('link',{name:'Host Link Preview',exact:true});
 await expect(preview).toHaveAttribute('href','/tournival/host/event_tournival-test?preview=1');
 await expect(preview).toHaveAttribute('target','_blank');
 await panel.getByRole('button',{name:'Copy Host Link',exact:true}).click();
 expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe('http://127.0.0.1:5185/tournival/host/event_tournival-test');
 expect(await page.evaluate(()=>window.hostPackCalls)).toEqual([]);
});
for(const kind of ['host-preview','rehearsal-host-preview']){
 test('host preview shows the same knockout layout without scoring or grants: '+kind,async({page})=>{
  await organiserOnly(page);
  await page.goto('/e2e/tournivalPublicHarness.html?kind='+kind+'&handover&locked');
  await expect(page.getByText(/Host Link Preview · Read-only/)).toBeVisible();
  await expect(page.getByText('Quarter-Finals',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Start Match',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Participant Contacts',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Refresh authoritative scores'}).click();
  const calls=await page.evaluate(()=>window.hostPreviewCalls);
  expect(calls).toEqual(Array.from({length:2},()=>({worker:'organiser',action:kind==='host-preview'?'get_state':'rehearsal_preview'})));
 });
}
