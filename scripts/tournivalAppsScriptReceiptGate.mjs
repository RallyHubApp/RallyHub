import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const store=new Map([['RALLYHUB_MAIL_GATEWAY_SECRET','fixture-secret']]);
let gmailCalls=0,mode='ok';
const context={
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>store.get(k),setProperty:(k,v)=>{if(mode==='write-lost'&&JSON.parse(v).state==='accepted')throw Error('receipt commit lost');store.set(k,v);}})},
  LockService:{getScriptLock:()=>({tryLock:()=>mode!=='lock-denied',releaseLock:()=>{}})},
  GmailApp:{sendEmail:()=>{gmailCalls++;if(mode==='unknown')throw Error('side effect unknown');}},
  Session:{getActiveUser:()=>({getEmail:()=> 'fixture@example.invalid'})},
  ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
};
const input={secret:'fixture-secret',to:'recipient@example.invalid',subject:'Fixture',textBody:'Example'};
runInNewContext(readFileSync('docs/email/clare-pickleball-mail-gateway.gs','utf8'),context);
const call=(data)=>context.doPost({postData:{contents:JSON.stringify({...input,...data})}});
for (const modeValue of ['ok','unknown','write-lost','lock-denied']){
 mode=modeValue;
 const prior=gmailCalls;
 const attempt='fixture-'+mode;
 const reply=call({correlationId:attempt});
 assert.equal(gmailCalls-prior,mode==='lock-denied'?0:1);
 const receipt=call({operation:'receipt',correlationId:attempt});
 assert.equal(receipt.state,mode==='ok'?'accepted':mode==='lock-denied'?'not_found':'uncertain');
 const replay=call({correlationId:attempt});
 assert.equal(gmailCalls-prior,mode==='lock-denied'?0:1);
 assert.equal(replay.ok,mode==='ok');
 assert.equal(reply.ok,mode==='ok');
}
mode='ok';
assert.equal(call({secret:'bad',operation:'receipt',correlationId:'fixture-ok'}).ok,false);
assert.equal(call({correlationId:''}).ok,true);
assert.equal(gmailCalls,4);
console.log('PASS: stable gateway request and independent receipt, replay no-duplicate, lock refusal, post-contact uncertainty, lost receipt write, secret check and legacy caller compatibility.');
