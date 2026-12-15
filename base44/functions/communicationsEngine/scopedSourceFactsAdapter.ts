import type {Facts,FactsAdapter,Intent,Module,Principal,Scope} from './communicationsContract.ts';
type CanonicalRecord = Facts & { recordId:string };
type PurposeResolver=(intent:Intent,principal:Principal)=>Promise<CanonicalRecord|null>;
const scopeKey=(scope:Scope)=>scope.kind==='platform'?['platform']:['tenant',scope.tenantId,scope.clubId];
/** Only authoritative source-record facts, never provider access or raw HTTP bodies. */
export function defineSourceFactsAdapter(module:Module,purposes:Readonly<Record<string,PurposeResolver>>):FactsAdapter{
 return async (intent,principal)=>{
  if(intent.source.module!==module||!Object.hasOwn(purposes,intent.source.purpose))return null;
  const facts=await purposes[intent.source.purpose](intent,principal);
  if(!facts||facts.recordId!==intent.source.recordId||facts.canonicalOccurrenceId!==intent.source.occurrenceId||
     JSON.stringify(scopeKey(facts.scope))!==JSON.stringify(scopeKey(intent.scope)))return null;
  const {recordId:_verifiedRecordId,...canonical}=facts;
  return canonical;
 };
}
