import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareSessionSportingHandoff as prepare} from '../../base44/shared/memberSessionSportingHandoff.mjs';
function setup(format='kotc', target_status='Draft', rows={a:{personId:'a',status:'confirmed',paymentReference:'receipt-a'}}){
 const scope={mode:'yellow',tenantId:'tenant',clubId:'club',rehearsalId:'yellow'};
 return {scope,session:{...scope,id:'session',active:true,cancelled:false,revision:7,feeMinor:550,rows,attendance:{}},
 link:{tenant_id:'tenant',club_id:'club',activity_id:'session',target_id:'draft',target_status,approved:true,format,side:'club_a'},
 players:Object.values(rows).map(r=>({tenant_id:'tenant',club_id:'club',person_id:r.personId,status:'Active',relationship_type:'member',relationship_status:'active',id:'p-'+r.personId})),
 names:new Map(Object.keys(rows).map(id=>[id,'Player '+id])),eligiblePersonIds:Object.keys(rows),selection:'confirmed',directImport:true};
}
test('direct import never returns an empty ready roster',()=>assert.equal(prepare(setup('kotc','Draft',{})).status,'not_enough_players'));
test('real Interclub lowercase draft status is accepted',()=>assert.equal(prepare(setup('interclub','draft')).status,'ready'));
test('non-draft interclub cannot import',()=>assert.equal(prepare(setup('interclub','active')).status,'not_linked'));
test('other formats do not accept unexpected status',()=>assert.equal(prepare(setup('kotc','draft')).status,'not_linked'));
test('confirmed eligible player may import before check-in',()=>assert.deepEqual(prepare(setup()).handoff.playerIds,['p-a']));
test('unpaid, waitlist, declined and payment pending exclude',()=>{let x=setup('kotc','Draft',{a:{personId:'a',status:'confirmed',paymentReference:'ref'},b:{personId:'b',status:'waiting'},c:{personId:'c',status:'confirmed'},d:{personId:'d',status:'payment_due'},e:{personId:'e',status:'declined'}});assert.deepEqual(prepare(x).handoff.playerIds,['p-a'])});
test('waived confirmed member is included',()=>{let x=setup();x.session.rows.a={personId:'a',status:'confirmed',paymentWaived:true};assert.deepEqual(prepare(x).handoff.playerIds,['p-a'])});
test('wrong tenant link rejected',()=>{let x=setup();x.link.tenant_id='other';assert.equal(prepare(x).status,'not_linked')});
test('cancelled session rejected',()=>{let x=setup();x.session.cancelled=true;assert.equal(prepare(x).status,'not_linked')});
test('duplicate person links never import',()=>{let x=setup();x.players.push({...x.players[0],id:'another-p'});assert.equal(prepare(x).status,'needs_player_links')});
test('staging retains four-player minimum',()=>{let x=setup();x.directImport=false;assert.equal(prepare(x).status,'not_enough_players')});
test('outside verified subgroup excluded even with payment',()=>{let x=setup();x.eligiblePersonIds=[];assert.equal(prepare(x).status,'not_enough_players')});
test('wrong target occurrence rejected',()=>{let x=setup();x.link.activity_id='other-session';assert.equal(prepare(x).status,'not_linked')});
test('interclub wrong side rejected',()=>{let x=setup('interclub','draft');x.link.side='unknown';assert.equal(prepare(x).status,'not_linked')});

