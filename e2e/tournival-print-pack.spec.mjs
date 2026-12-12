import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
const fileText=(command,args)=>execFileSync(command,args,{encoding:'utf8'});

async function enterPrintCentre(page){
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.addInitScript(()=>{window.print=()=>{window.printDialogOpened=(window.printDialogOpened||0)+1};});
 await page.goto('/e2e/tournivalThursdayHarness.html');
 await page.getByRole('button',{name:'Prepare print pack',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Tournival Print Centre'})).toBeVisible();
}
async function printPack(page,testInfo,expected,orientations){
 await page.getByRole('button',{name:'Print selected sheets',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.printDialogOpened)).toBe(1);
 const path=testInfo.outputPath('pack.pdf');
 await page.pdf({path,format:'A4',preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false});
 const metadata=fileText('pdfinfo',['-f','1','-l',String(expected.length+1),path]);
 const count=Number(metadata.match(/^Pages:\s+(\d+)$/m)?.[1]);
 const text=fileText('pdftotext',['-layout',path,'-']).split('\f');
 if(text.at(-1)==='')text.pop();
 const pageTitles=text.map(p=>p.split('\n').map(l=>l.trim()).filter(Boolean).slice(0,5).join(' | '));
 console.log('Printed pages:',JSON.stringify(pageTitles));
 expect(pageTitles.map(title=>expected.find(want=>title.includes(want))||title)).toEqual(expected);
 expect(count).toBe(expected.length);
 const pageSizes=[...metadata.matchAll(/^Page\s+\d+\s+size:\s+([\d.]+)\s+x\s+([\d.]+)/gm)];
 expect(pageSizes.map(([,w,h])=>Number(w)>Number(h)?'landscape':'portrait')).toEqual(orientations);
}
test('default 20-player pack starts with score sheet 1, not a blank page',async({page},testInfo)=>{
 await enterPrintCentre(page);
 await page.getByRole('button',{name:'Preview selected sheets'}).click();
 await expect(page.getByRole('heading',{name:/Master Score Sheet/}).first()).toBeVisible();
 await printPack(page,testInfo,['Master Score Sheet · 1','Master Score Sheet · 2','Blank Knockout Bracket'],['landscape','landscape','landscape']);
});
test('A4 mixed landscape and portrait sheets print in order with no blank pages',async({page},testInfo)=>{
 await enterPrintCentre(page);
 await page.getByRole('checkbox',{name:/Master Fixture Schedule/}).check();
 await page.getByRole('checkbox',{name:/Player Check-In/}).check();
 await printPack(page,testInfo,['Master Score Sheet · 1','Master Score Sheet · 2','Master Fixture Schedule · Round 1','Master Fixture Schedule · Round 3','Player Check-In · Alphabetical','Blank Knockout Bracket'],['landscape','landscape','portrait','portrait','portrait','landscape']);
});
test('a single portrait check-in sheet is the only printed page',async({page},testInfo)=>{
 await enterPrintCentre(page);
 await page.getByRole('checkbox',{name:/Master Qualification Score Sheet/}).uncheck();
 await page.getByRole('checkbox',{name:/Blank Knockout Bracket/}).uncheck();
 await page.getByRole('checkbox',{name:/Player Check-In/}).check();
 await printPack(page,testInfo,['Player Check-In · Alphabetical'],['portrait']);
});

test('Tournival cut-out slips print all 20 matches on two portrait pages',async({page},testInfo)=>{
 await enterPrintCentre(page);
 await page.getByRole('checkbox',{name:/Master Qualification Score Sheet/}).uncheck();
 await page.getByRole('checkbox',{name:/Blank Knockout Bracket/}).uncheck();
 await page.getByRole('checkbox',{name:/Cut-out Match Slips/}).check();
 await page.getByRole('button',{name:'Preview selected sheets'}).click();
 const slips=page.locator('.rhpp-page:visible [data-match-slip]');
 await expect(slips).toHaveCount(20);
 await expect(page.locator('.rhpp-page:visible [data-match-slip="Q4.5"]')).toContainText('Opponent signature');
 await expect(page.locator('.rhpp-page:visible [data-match-slip="Q4.5"]')).toContainText('Court ____');
 expect(await page.locator('.rhpp-page:visible .rhpp-slip-brand img').count()).toBe(20);
 await printPack(page,testInfo,['Cut-out Match Slips · 1/2','Cut-out Match Slips · 2/2'],['portrait','portrait']);
 const texts=fileText('pdftotext',['-layout',testInfo.outputPath('pack.pdf'),'-']).split('\f');
 expect(texts.slice(0,2).map(p=>p.match(/Opponent signature/g)?.length)).toEqual([16,4]);
 expect(texts[0]).toMatch(/Q1\.1/);
 expect(texts[1]).toMatch(/Q4\.5/);
});
test('Tournival slips can print with existing mixed-orientation sheets without blanks',async({page},testInfo)=>{
 await enterPrintCentre(page);
 await page.getByRole('checkbox',{name:/Cut-out Match Slips/}).check();
 await printPack(page,testInfo,['Master Score Sheet · 1','Master Score Sheet · 2','Cut-out Match Slips · 1/2','Cut-out Match Slips · 2/2','Blank Knockout Bracket'],['landscape','landscape','portrait','portrait','landscape']);
});
