import assert from 'node:assert/strict';
import {reliableTournivalSave} from '../src/lib/tournivalReliableSave.js';
for(const phase of ['qualification','knockout creation','semi-final','final']){
 for(const fault of ['lost response','429','503','409']){
  let calls=0,commits=0,seen=null;const payload={operationId:'test-'+phase,expectedRevision:7,state:phase};const sleep=async()=>{};
  const send=async p=>{assert.equal(p,payload);calls++;
   if(fault==='409')throw Object.assign(Error('conflict'),{status:409});
   if(calls===1&&fault!=='lost response')throw Object.assign(Error(fault),{status:Number(fault)});
   if(seen!==p.operationId){seen=p.operationId;commits++;}
   if(calls===1)throw Error('response lost');
   return {data:{success:true,revision:8}};
  };
  if(fault==='409'){await assert.rejects(reliableTournivalSave(send,payload,{sleep}));assert.equal(calls,1);assert.equal(commits,0);}
  else{await reliableTournivalSave(send,payload,{sleep});assert.equal(calls,2);assert.equal(commits,1);}
 }
}
console.log('PASS 16 fault injection cases; same payload, one commit, no retry on conflict');

for(const headers of [{},new Headers({'Retry-After':'31'})]){
 let calls=0,delay=0;
 await reliableTournivalSave(async()=>{if(++calls===1)throw Object.assign(Error('quota'),{response:{status:429,headers}});return {data:{success:true}};},{operationId:'quota-test'},{sleep:async ms=>{delay=ms}});
 assert.ok(delay>=31000);assert.equal(calls,2);
}
console.log('PASS quota cooldown cases');
