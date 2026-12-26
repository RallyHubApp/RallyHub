import test from 'node:test';
import assert from 'node:assert/strict';
import {consumeAccessTokenClear,loginOutcome} from '../src/lib/authBootstrap.mjs';
test('clear request is consumed once and old stored flag never clears a new verified token',()=>{
 const map=new Map([['base44_access_token','old'],['token','old']]);
 const location={href:'https://test.invalid/login?clear_access_token=true&returnTo=%2Fsocial-tournival#top'};
 const storage={removeItem:k=>map.delete(k)};
 const history={replaceState(_,__,path){location.href='https://test.invalid'+path;}};
 assert.equal(consumeAccessTokenClear(location,history,storage),true);
 assert.equal(map.has('base44_access_token'),false);assert.equal(location.href,'https://test.invalid/login?returnTo=%2Fsocial-tournival#top');
 map.set('base44_access_token','new-server-token');map.set('base44_clear_access_token','true');
 assert.equal(consumeAccessTokenClear(location,history,storage),false);assert.equal(map.get('base44_access_token'),'new-server-token');assert.equal(map.has('base44_clear_access_token'),false);
});
test('MFA challenge cannot be mistaken for successful sign-in even if malformed or carrying a token',()=>{
 assert.equal(loginOutcome({mfa_required:true,mfa_session_token:'challenge',mfa_methods:['totp'],next_step:'verify'}),'challenge');
 assert.equal(loginOutcome({mfa_session_token:'challenge',next_step:'enroll'}),'challenge');
 assert.equal(loginOutcome({mfa_required:true,access_token:'not-valid-until-factor'}),'invalid');
 assert.equal(loginOutcome({mfa_session_token:'challenge',mfa_methods:['unknown']}),'invalid');
 assert.equal(loginOutcome({access_token:'server-issued'}),'signed_in');
 assert.equal(loginOutcome({}),'invalid');
});
