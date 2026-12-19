import {test,expect} from '@playwright/test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openMemberSessionSqliteBackend} from '../testing/ccc/memberSessionSqliteBackend.mjs';
import {createRallyHubFeedbackGateway} from '../base44/shared/rallyHubFeedbackGateway.mjs';

for(const survey of [false,true])test('standalone '+(survey?'survey with written feedback and metrics':'multi-question poll'),async({browser})=>{
 const dir=mkdtempSync(join(tmpdir(),'rh-feedback-browser-')),raw=openMemberSessionSqliteBackend(join(dir,'feedback.sqlite'));
 const hc=await browser.newContext({viewport:{width:360,height:720}});
 const mc=await browser.newContext({viewport:{width:390,height:800}});
 const kind=survey?'survey':'poll';
 const capital=survey?'Survey':'Poll';
 try{
  const scope={tenantId:'practice',clubId:'club',realm:'private',mode:'yellow'};
  for(const [context,accountId,manager] of [[hc,'admin',true],[mc,'member',false]]){
   const api=createRallyHubFeedbackGateway({scope,backend:raw,authorize:async()=>({authenticated:true,...scope,accountId,
    personId:accountId,canManageFeedback:manager,canVote:!manager,audiencePersonIds:['member','another']})});
   await context.route('**/__yellow_club_feedback__',async route=>{
    const incoming=route.request(),res=await api(new Request(incoming.url(),{method:'POST',body:incoming.postData()}));
    await route.fulfill({status:res.status,contentType:'application/json',body:await res.text()});
   });
  }
  const h=await hc.newPage(),m=await mc.newPage();
  await Promise.all([h.goto('/e2e/rallyHubFeedbackHarness.html?manager=yes'),m.goto('/e2e/rallyHubFeedbackHarness.html')]);
  const start=capital+'s';
  await h.getByText(start,{exact:true}).click();
  await m.getByText(start,{exact:true}).click();
  await expect(m.getByText('No '+kind+'s here yet.',{exact:true})).toBeVisible();
  await h.getByRole('button',{name:'New '+kind,exact:true}).click();
  await h.getByRole('textbox',{name:capital+' title',exact:true}).fill('Club input');
  await h.getByRole('textbox',{name:'Question 1 text',exact:true}).fill('Would you come on Tuesday?');
  await h.getByRole('textbox',{name:'Question 1 choice 1',exact:true}).fill('Yes');
  await h.getByRole('textbox',{name:'Question 1 choice 2',exact:true}).fill('No');
  await h.getByRole('button',{name:'Add question',exact:true}).click();
  await h.getByRole('textbox',{name:'Question 2 text',exact:true}).fill(survey?'What should change?':'Where should we meet?');
  if(survey)await h.getByRole('combobox',{name:'Answer type 2',exact:true}).selectOption('text');
  else{
   await h.getByRole('textbox',{name:'Question 2 choice 1',exact:true}).fill('Main hall');
   await h.getByRole('textbox',{name:'Question 2 choice 2',exact:true}).fill('Club room');
  }
  await h.getByRole('button',{name:'Save draft',exact:true}).click();
  await expect(h.getByText(capital+' saved as a draft.',{exact:true})).toBeVisible();
  await h.getByRole('button',{name:'Open '+kind,exact:true}).click();
  await expect(h.getByText(capital+' opened.',{exact:true})).toBeVisible();
  await m.getByRole('button',{name:'Refresh '+kind+'s',exact:true}).click();
  await m.getByRole('radio',{name:'Yes',exact:true}).check();
  if(survey)await m.getByRole('textbox',{name:'What should change? (required)',exact:true}).fill('More coaching for new players.');
  else await m.getByRole('radio',{name:'Main hall',exact:true}).check();
  await m.getByRole('button',{name:survey?'Submit survey':'Vote',exact:true}).click();
  await expect(m.getByText(survey?'Response saved.':'Vote saved.',{exact:true})).toBeVisible();
  await h.getByRole('button',{name:'Refresh '+kind+'s',exact:true}).click();
  await h.getByText('Results and response rate',{exact:true}).click();
  await expect(h.getByText('1 of 2 invited responded (50%)',{exact:true})).toBeVisible();
  await expect(h.getByText('Yes: 1 (100%)',{exact:true})).toBeVisible();
  if(survey){
   await h.getByText('Written feedback (1)',{exact:true}).click();
   await expect(h.getByText('More coaching for new players.',{exact:true})).toBeVisible();
  } else await expect(h.getByText('Main hall: 1 (100%)',{exact:true})).toBeVisible();
  expect(await h.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
 }finally{
  await hc.close();await mc.close();raw.close();rmSync(dir,{recursive:true,force:true});
 }
});
