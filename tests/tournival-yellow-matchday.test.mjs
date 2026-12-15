import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isYellowMatchday} from '../src/lib/tournivalYellowMatchday.js';

test('Red route, ordinary state, and query-shaped input cannot select the Yellow clock',()=>{
 assert.equal(isYellowMatchday(null,{rehearsal:true}),false);
 for(const state of [null,{rehearsal:false},{rehearsal:'true'},{}])assert.equal(isYellowMatchday('existing-record',state),false);
 assert.equal(isYellowMatchday({rehearsalId:'existing-record'},{rehearsal:true}),false);
 assert.equal(isYellowMatchday('existing-record',{rehearsal:true}),true);
});
test('both Yellow mounts gate candidate clock and Red polling callbacks stay on legacy routes',()=>{
 const host=readFileSync('src/pages/PublicTournivalHost.jsx','utf8');
 const admin=readFileSync('src/components/tournival/TournivalView.jsx','utf8');
 assert.match(host,/isYellowMatchday\(rehearsalId,state\)\?YellowTournivalRoundClock:TournivalRoundClock/);
 assert.match(host,/if\(!isYellowMatchday\(rehearsalId,current\)\)\{await refresh\(\);return;\}/);
 assert.doesNotMatch(host,/clientEventStatus|conditional:/);
 assert.match(admin,/const autoKnockoutDraft=!!\(yellowMatchday&&isAdmin/);
 assert.doesNotMatch(admin,/sportingOnly:true/);
});
