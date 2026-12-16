import test from 'node:test';
import assert from 'node:assert/strict';
// Acceptance fixture for native booking: occurrence identity belongs to the club session,
// not the venue supplier booking or invoice. These rules are not wired into the live feed.
const venue='doora-barefield';
const closedDays=new Set(['2026-12-21','2026-12-24','2026-12-28','2026-12-31']);
const slot=(day,start,place=venue)=>({day,start,venue:place,id:[place,day,start].join('/'),responses:['fixture-member']});
const visible=rows=>rows.filter(r=>r.venue!==venue||!closedDays.has(r.day));
const when=(iso)=>new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso));
const applyVenueHold=(sessions,hold)=>sessions.map(s=>s.venue===hold.venue&&s.day===hold.day
  ? {...s,venueReference:hold.reference} : s);
test('rebooked hall with the same dates does not create another occurrence or alter member responses',()=>{
 const original=[slot('2027-01-04','19:00'),slot('2027-01-04','20:30'),slot('2027-01-07','19:00'),slot('2027-01-06','19:00','ennistymon')];
 const days=[{venue,day:'2027-01-04'},{venue,day:'2027-01-07'}];
 const old=days.reduce((rows,day)=>applyVenueHold(rows,{...day,reference:'old-paygo'}),original);
 const updated=days.reduce((rows,day)=>applyVenueHold(rows,{...day,reference:'monthly-invoice'}),old);
 assert.equal(updated.length,original.length);
 assert.deepEqual(updated.map(x=>[x.id,x.responses]),original.map(x=>[x.id,x.responses]));
 assert.equal(updated.filter(x=>x.venueReference==='monthly-invoice').length,3);
});
test('Christmas exclusion affects exactly eight Doora-Barefield sessions, not other venues or January',()=>{
 const christmas=[...closedDays].flatMap(d=>[slot(d,'19:00'),slot(d,'20:30')]);
 const other=[slot('2026-12-23','19:00','ennistymon'),slot('2026-12-24','19:00','other-venue'),slot('2027-01-04','19:00'),slot('2027-01-07','20:30')];
 assert.equal(christmas.length,8);
 assert.deepEqual(visible([...christmas,...other]),other);
});
test('Doora-Barefield begins at 19:00 Dublin time either side of the spring clock change',()=>{
 assert.equal(when('2027-03-25T19:00:00Z'),'19:00');
 assert.equal(when('2027-03-29T18:00:00Z'),'19:00');
});
