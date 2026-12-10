import test from 'node:test';
import assert from 'node:assert/strict';
import {tournivalHostNames} from '../src/lib/tournivalHostNames.mjs';

const incoming='6aaa11112222333344445555';
const stale=[{id:'p0',full_name:'Monica Example'},{id:'outgoing',full_name:'Previous Player'}];
const selected={id:incoming,full_name:'Tom Example'};
const state={playerIds:[...stale.map(p=>p.id),incoming],
 matches:Array.from({length:4},(_,i)=>({round:i+1,teamA:[incoming,'p0'],teamB:['p2','p3']}))};

test('a successfully selected replacement resolves in all four rounds before the roster reloads',()=>{
 const map=tournivalHostNames({state,players:stale,recent:[selected]});
 assert.deepEqual(state.matches.map(m=>m.teamA.map(id=>map[id])),Array(4).fill(['Tom Example','Monica Example']));
 assert.equal(map.outgoing,'Previous Player');
});

test('server sporting names and directory resolve an incoming player while registration is stale',()=>{
 assert.equal(tournivalHostNames({state,players:stale,official:[selected]})[incoming],'Tom Example');
 const map=tournivalHostNames({state,players:stale,directory:[selected,{id:'unrelated',full_name:'Other Member'}]});
 assert.equal(map[incoming],'Tom Example');
 assert.equal(Object.hasOwn(map,'unrelated'),false);
});

test('missing lookups never show an ID, and rehearsal rows keep their own names',()=>{
 const idAsName={id:incoming,full_name:incoming};
 assert.equal(tournivalHostNames({state,players:stale,official:[idAsName]})[incoming],'Player name unavailable');
 const map=tournivalHostNames({state,players:stale,official:[selected],rehearsalRoster:[{playerId:incoming,name:'Rehearsal Guest'}]});
 assert.equal(map[incoming],'Rehearsal Guest');
});
