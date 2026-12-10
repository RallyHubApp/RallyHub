import {test,expect} from '@playwright/test';
const prefix='/__membership-fixture__/';
const applicant={id:'applicant-1',fullName:'Synthetic Applicant',email:'applicant@example.invalid'};
const count=records=>Object.fromEntries([...new Set(records)].sort().map(key=>[key,records.filter(x=>x===key).length]));
const core=records=>records.filter(r=>/^(membershipRecord|membershipApplication|waitingList|ClubCampaignAudience)\//.test(r));
test('real Membership Console approves once and retains correct state on 429',async({page})=>{
 const requests=[];let state='pending', failApproval=true,failRead=false;
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());if(u.hostname!=='127.0.0.1')return route.abort();
  if(!u.pathname.startsWith(prefix))return u.pathname.startsWith('/api/')?route.abort():route.continue();
  const key=u.pathname.slice(prefix.length); requests.push(key); let data={success:true};let status=200;
  if(key==='membershipRecord/admin_meta')data={club:{name:'Clare Pickleball'},fieldCatalog:[{key:'full_name',label:'Name'}],paymentStatuses:[],membershipStatuses:[]};
  if(key==='membershipRecord/admin_list')data={rows:[],counts:{}};
  if(key==='membershipApplication/admin_count')data={success:true,approvalCount:state==='pending'?1:0};
  if(key==='membershipApplication/admin_list'){
   data={success:true,config:{club:{name:'Clare Pickleball'}},applications:[],pendingApprovals:state==='pending'?[applicant]:[],approvedInvitations:state==='approved'?[applicant]:[],counts:{awaitingApproval:state==='pending'?1:0}};
   if(failRead){status=429;data={error:'Too many requests'};}
  }
  if(key==='ClubCampaignAudience/filter')data=[];
  if(key==='waitingList/admin_count')data={success:true,counts:{active:3,targetExperience:2,priority:1}};
  if(key==='membershipApplication/admin_venue_hosts_get')data={success:true,venues:[]};
  if(key==='membershipApplication/admin_approve_request'){
   expect(route.request().postDataJSON().requestId).toBe(applicant.id);
   if(failApproval){status=429;data={error:'Too many requests'};}
   else {state='approved';data={success:true,emailSent:true,magicInviteUrl:'https://example.invalid/synthetic'};}
  }
  return route.fulfill({status,json:data});
 });
 await page.goto('/e2e/membership-rate-harness.html?app_id=test&access_token=fixture');
 const approve=page.getByRole('button',{name:'Approve & create private link'});
 await expect(approve).toBeVisible();
 await expect.poll(()=>core(requests).length).toBe(5);
 expect(requests).toHaveLength(8);
 expect(requests).not.toContain('waitingList/admin_count');
 expect(requests).not.toContain('membershipApplication/admin_venue_hosts_get');
 expect(requests).not.toContain('ClubCampaignAudience/filter');
 console.log('COLD_MOCK_HTTP', JSON.stringify(count(requests)));
 let marker=requests.length;
 await approve.click();
 await expect(page.getByText('Too many requests',{exact:true})).toBeVisible();
 await expect(approve).toBeEnabled();
 expect(state).toBe('pending');expect(count(requests.slice(marker))).toEqual({'membershipApplication/admin_approve_request':1});
 console.log('APPROVAL_429_MOCK_HTTP',JSON.stringify(count(requests.slice(marker))));
 marker=requests.length;failApproval=false;
 await approve.click();
 await expect(page.getByText('Approved — awaiting membership completion',{exact:true})).toBeVisible();
 await expect.poll(()=>requests.slice(marker).length).toBe(3);
 expect(count(requests.slice(marker))).toEqual({'membershipApplication/admin_approve_request':1,'membershipApplication/admin_count':1,'membershipApplication/admin_list':1});
 console.log('APPROVAL_SUCCESS_MOCK_HTTP',JSON.stringify(count(requests.slice(marker))));
 marker=requests.length;failRead=true;
 await page.getByRole('button',{name:'Refresh',exact:true}).click();
 await expect(page.getByText('Membership applications could not be loaded.',{exact:false})).toBeVisible();
 await expect(page.getByText('Approved — awaiting membership completion',{exact:true})).toBeVisible();
 await expect(approve).toHaveCount(0);
 await expect.poll(()=>requests.slice(marker).length).toBe(4);
 expect(count(requests.slice(marker))).toEqual({'membershipApplication/admin_list':1,'membershipRecord/admin_dashboard_counts':1,'membershipRecord/admin_list':1,'membershipRecord/admin_meta':1});
 console.log('REFRESH_429_MOCK_HTTP',JSON.stringify(count(requests.slice(marker))));
 marker=requests.length;
 await page.getByRole('button',{name:'Show waiting-list summary'}).press('Enter');
 await expect(page.getByText('3 active prospects',{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'Show venue-host settings'}).press('Enter');
 await expect(page.getByRole('button',{name:'Save Ennistymon hosts'})).toBeVisible();
 await page.getByRole('button',{name:'Open saved membership lists'}).press('Enter');
 await expect(page.getByLabel('Open saved list')).toBeVisible();
 await expect.poll(()=>requests.slice(marker).length).toBe(3);
 expect(count(requests.slice(marker))).toEqual({'ClubCampaignAudience/filter':1,'membershipApplication/admin_venue_hosts_get':1,'waitingList/admin_count':1});
 console.log('ON_DEMAND_MOCK_HTTP',JSON.stringify(count(requests.slice(marker))));
}); 
