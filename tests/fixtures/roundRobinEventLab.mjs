import {readFile, writeFile, rename, mkdir, unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {applyRoundRobinCommand, roundRobinStandings} from '../../src/lib/roundRobinCompetition.js';
import {reviewRoundRobinStoredResults} from '../../base44/functions/duprIntegration/storedCompetitionMatchReview.ts';

// Local test adapter only. No live credentials, Base44 entities, or write calls.
const allowedId = id => typeof id === 'string' && /^lab-[a-z0-9-]{1,39}$/.test(id);
const commandKeys={
 allocate:['matchId','court'], moveCourt:['matchId','court'], defer:['matchId'], start:['matchId'],
 swapPlayers:['playerIds'], score:['matchId','a','b','serving'], finalise:[],
};
const reply=(status,data)=>({status,data});
const denied=()=>reply(404,{error:'Event not available.'});
const project=state=>({
 id:state.id,status:state.status,revision:state.revision,courts:state.courts,
 matches:state.matches.map(({id,court,status,round,team1_names,team2_names,scores,winner_team})=>({
  id,court,status,round,team1_names,team2_names,scores,winner_team
 })),
 standings:roundRobinStandings(state).map(({name,played,wins,losses,rank})=>({name,played,wins,losses,rank})),
});
const readCommand=(input)=>{
 const {operationId,expectedRevision,kind}=input||{};
 if(!/^[a-z0-9-]{1,48}$/.test(operationId||'')||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||
  !Object.hasOwn(commandKeys,kind))return null;
 const command={kind,expectedRevision};
 for(const k of commandKeys[kind]){
  if(k==='matchId'&&!/^[a-z0-9-]{1,65}$/.test(input[k]||''))return null;
  if(k==='court'&&(!Number.isInteger(input[k])||input[k]<1||input[k]>20))return null;
  if(k==='playerIds'&&(!Array.isArray(input[k])||input[k].length!==2||!input[k].every(allowedId)))return null;
  if(k==='a'||k==='b'){if(!Number.isInteger(input[k])||input[k]<0||input[k]>99)return null;}
  if(k==='serving'&&input[k]!=null&&!['A','B'].includes(input[k]))return null;
  if(input[k]!=null)command[k]=input[k];
 }
 return {id:operationId,command};
};
export function createLocalRoundRobinStore({directory,accounts,clock=()=>new Date().toISOString()}){
 const queue=new Map();
 const path=id=>join(directory,id+'.json');
 const find=async id=>{try{return JSON.parse(await readFile(path(id),'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}};
 const write=async row=>{
  const temp=path(row.eventId)+'.'+randomUUID()+'.tmp';
  await writeFile(temp,JSON.stringify(row),{mode:0o600});
  try{await rename(temp,path(row.eventId));}catch(e){await unlink(temp).catch(()=>{});throw e;}
 };
 const runSerial=(id,fn)=>{
  const prior=queue.get(id)||Promise.resolve();
  const next=prior.catch(()=>{}).then(fn);
  queue.set(id,next);
  return next.finally(()=>{if(queue.get(id)===next)queue.delete(id);});
 };
 const read=async({eventId,account,operation,input})=>{
  const roles=allowedId(eventId)&&account?.eventRoles;
  if(!account)return reply(401,{error:'Sign in to the local fixture.'});
  const role=roles&&Object.hasOwn(roles,eventId)?roles[eventId]:null;
  if(!['host','viewer'].includes(role))return denied();
  const handle=async()=>{
   const row=await find(eventId);
   if(!row||row.tenantId!==account.tenantId)return denied();
   if(operation==='read')return reply(200,{access:role,state:role==='host'?row.state:project(row.state)});
   if(role!=='host')return reply(403,{error:'Viewer access is read-only.'});
   if(operation==='review'){
    const report=reviewRoundRobinStoredResults(row.state,{event:{rehearsal:true,clubAuthorised:false},identities:{}});
    return reply(200,{mode:report.mode,gate:report.gate,providerCalled:report.providerCalled,total:report.candidates.length});
   }
   if(operation!=='command')return denied();
   const intent=readCommand(input);if(!intent)return reply(400,{error:'Invalid command.'});
   const fingerprint=JSON.stringify(intent.command), previous=row.operations.find(x=>x.id===intent.id);
   if(previous){
    if(previous.accountId!==account.id||previous.fingerprint!==fingerprint)return reply(409,{error:'Operation ID conflict.'});
    return reply(200,{replayed:true,revision:previous.revision,state:row.state});
   }
   if(intent.command.expectedRevision!==row.state.revision)return reply(409,{error:'The event changed. Refresh first.',revision:row.state.revision});
   let state;
   try{state=applyRoundRobinCommand(row.state,intent.command,clock);}
   catch(e){return reply(422,{error:e.message});}
   const operations=[...row.operations,{id:intent.id,accountId:account.id,fingerprint,revision:state.revision}];
   await write({...row,state,operations});
   return reply(200,{replayed:false,revision:state.revision,state});
  };
  return operation==='command'?runSerial(eventId,handle):handle();
 };
 return {
  // Synthetic test code alone seeds rows. Nothing at the HTTP layer can create one.
  async seed({eventId,tenantId,state}){
   if(!allowedId(eventId)||!allowedId(tenantId)||state?.id!==eventId||state.sandbox!==true||state.duprEnabled!==false)
    throw Error('Only isolated, unrated Round Robin fixtures can be seeded.');
   await mkdir(directory,{recursive:true});
   const row={eventId,tenantId,state,operations:[]};
   await writeFile(path(eventId),JSON.stringify(row),{flag:'wx',mode:0o600});
  },
  connect({eventId,token,operation,input}){return read({eventId,account:accounts.get(token),operation,input});},
 };
}

export async function listenOnLoopback(store){
 const server=createServer(async(req,res)=>{
  const end=({status,data})=>{
   res.writeHead(status,{'content-type':'application/json','cache-control':'private, no-store'});
   res.end(JSON.stringify(data));
  };
  try{
   const url=new URL(req.url,'http://127.0.0.1');
   const m=/^\/fixture\/(lab-[a-z0-9-]{1,39})(\/(command|review))?$/.exec(url.pathname);
   if(!m||(m[3]==='command'?req.method!=='POST':req.method!=='GET'))return end(denied());
   const token=(req.headers.authorization||'').replace(/^Bearer /,'');
   const operation=m[3]||'read';
   let input;
   if(operation==='command'){
    let body='';
    for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>2048)return end(reply(413,{error:'Sample input too large.'}));}
    try{input=JSON.parse(body);}catch{return end(reply(400,{error:'Invalid JSON.'}));}
   }
   return end(await store.connect({eventId:m[1],token,operation,input}));
  }catch{return end(reply(500,{error:'Local fixture unavailable.'}));}
 });
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
 return {base:'http://127.0.0.1:'+server.address().port,close:()=>new Promise((ok,fail)=>server.close(e=>e?fail(e):ok()))};
}
