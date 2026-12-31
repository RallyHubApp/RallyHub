import {fixture,admin,person} from './privateComplianceFixture.ts';
import {handleFormatUat} from './crossFormatService.ts';
import {handlePlayerUat} from './playerUat.ts';

/** Runs only against in-memory fixtures. Never receives the real Base44 client,
 * never calls a provider, and cannot write app records.
 */
export async function runPrivateCompliance(){
 const checks:{name:string;passed:boolean}[]=[];
 const check=(name:string,pass:boolean)=>{checks.push({name,passed:pass});if(!pass)throw Error(name);};
 const call=async(f:any,kind:string,action:string,user:any,extra:any={})=>{
  const r=await handleFormatUat('uat_format_'+action,{kind,eventId:'event1',tenantId:'tenant1',clubId:'club1',...extra},f.b,user);
  return {status:r!.status,body:await r!.json()};
 };
 try{
  for(const kind of ['KOTC','INTERCLUB','TOURNIVAL','ROUND_ROBIN','COMPASS','LEGACY']){
   const f=fixture(kind);
   const config=await call(f,kind,'config',admin,{enabled:true,matchType:'RALLY',sourceKind:'PARTNER',confirmUatTest:true,
    ...(kind==='LEGACY'?{legacyRule:'first_11_by1',legacyBestOf:1}:{})});
   check(kind+' configuration',config.status===200);
   let p=await call(f,kind,'preview',admin);check(kind+' no consent no results',p.status===200&&p.body.matches.length===0);
   for(const id of ['a','b','c','d']){
    const c=await call(f,kind,'consent',person(id),{accepted:true});check(kind+' consent '+id,c.status===200);
   }
   p=await call(f,kind,'preview',admin);
   check(kind+' saved score review',p.status===200&&p.body.matches.length>0&&p.body.matches[0].scoreA===11);
   const deny=await call(f,kind,'submit',person('a'),{confirmUatTest:true,reviewDigest:p.body.reviewDigest,identifiers:[p.body.matches[0].identifier]});
   check(kind+' member submit denied',deny.status===403);
   const stale=await call(f,kind,'submit',admin,{confirmUatTest:true,reviewDigest:'stale',identifiers:[p.body.matches[0].identifier]});
   check(kind+' stale review denied',stale.status===409);
   check(kind+' no provider ledger writes',f.data.DuprUatSubmission.length===0);
  }
  return {success:true,environment:'synthetic-only',checks:checks.length,passed:checks.filter(c=>c.passed).length,results:checks,providerCalled:false,realRecordsWritten:false};
 }catch(e){return {success:false,environment:'synthetic-only',checks:checks.length,passed:checks.filter(c=>c.passed).length,results:checks,error:String((e as Error).message),providerCalled:false,realRecordsWritten:false};}
}
