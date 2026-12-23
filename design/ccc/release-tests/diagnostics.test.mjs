import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const route=fs.readFileSync('design/ccc/hosted/isolated-yellow-paid-probe.js','utf8');
const sandboxCode='SYNTHETIC';
const fn=new Function('sandboxCode',route.slice(route.indexOf('async function sandboxVerification'),route.indexOf('async function sandboxKey'))+';return sandboxVerification;')(sandboxCode);
const key='dummy-never-real';
const good=async name=>name.endsWith('KEY')?key:sandboxCode;
const ok=async (url,options)=>{assert.equal(url,'https://api.sumup.com/v1/merchants/SYNTHETIC');assert.equal(options.headers.Authorization,'Bearer '+key);assert.equal(options.redirect,'error');return {ok:true,json:async()=>({merchant_code:sandboxCode,sandbox:true})}};
for(const [name,read,fetch,stage] of [
 ['secret lookup exception',async()=>{throw Error('dummy-never-real')},ok,'sandbox secret access unavailable'],
 ['secret absence',async()=>null,ok,'sandbox credential unavailable'],
 ['merchant mismatch',async name=>name.endsWith('KEY')?key:'other',ok,'sandbox merchant configuration does not match'],
 ['network exception',good,async()=>{throw Error('dummy-never-real')},'sandbox merchant network request unavailable'],
 ['provider rejected',good,async()=>({ok:false,status:403}),'sandbox merchant verification rejected'],
 ['unreadable JSON',good,async()=>({ok:true,json:async()=>{throw Error('dummy-never-real')}}),'sandbox merchant response unreadable'],
 ['wrong merchant',good,async()=>({ok:true,json:async()=>({merchant_code:'other',sandbox:true})}),'merchant is not confirmed as sandbox'],
 ['live merchant never accepted',good,async()=>({ok:true,json:async()=>({merchant_code:sandboxCode,sandbox:false})}),'merchant is not confirmed as sandbox'],
 ['missing sandbox flag never accepted',good,async()=>({ok:true,json:async()=>({merchant_code:sandboxCode})}),'merchant is not confirmed as sandbox'],
 ]){
 test(name,async()=>{const r=await fn(read,fetch);assert.equal(r.stage,stage);assert.equal(r.key,undefined);assert.equal(JSON.stringify(r).includes(key),false)});
}
test('exact sandbox proof returns usable key only to internal caller',async()=>{assert.equal((await fn(good,ok)).key,key);assert.match(route,/sandboxVerified:true,realFunds:false/);assert.doesNotMatch(route,/return reply\(result\)/)});
