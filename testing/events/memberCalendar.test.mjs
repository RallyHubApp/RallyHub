import test from 'node:test';
import assert from 'node:assert/strict';
import {directoryCalendarItems, filterDirectoryCalendar, directoryCalendarClubs} from '../../src/lib/memberCalendar.mjs';
const a={id:'a',name:'Munster Open fixture',start_date:'2027-02-13',end_date:'2027-02-14',event_slug:'munster-open',host:{id:'munster',name:'Munster organisers'},event_internal_info:'should not display'};
const b={id:'b',name:'Clare public event',start_date:'2027-02-14',event_start_time:'09:30',event_end_time:'12:00',host:{id:'clare',name:'Clare Pickleball'}};
test('maps canonical dates, named hosts, safe event details, and blank coordinates',()=>{
 const [first,second]=directoryCalendarItems([a,b]);
 assert.equal(first.allDay,true);assert.equal(second.allDay,false);
 assert.equal(second.end,'2027-02-14T12:00:00');assert.equal(first.latitude,null);
 assert.equal(first.public_event_url,'/events/munster-open');assert.equal(second.public_event_url,null);
 assert.ok(!JSON.stringify(first).includes(a.event_internal_info));
});
test('filters by organiser and inclusive date range, with alphabetic organiser list',()=>{
 const items=directoryCalendarItems([b,a,{...a,id:'old',status:'Archived'}]);
 assert.deepEqual(directoryCalendarClubs(items).map(x=>x[0]),['clare','munster']);
 assert.deepEqual(filterDirectoryCalendar(items,'munster','2027-02-14').map(x=>x.id),['directory:a']);
 assert.equal(filterDirectoryCalendar(items,'clare','2027-02-13').length,0);
 assert.equal(items.length,2);
});
test('a later list refresh replaces outdated values and removes an unpublished row',()=>{
 const fresh=directoryCalendarItems([{...a,name:'New title',event_status_override:'postponed',start_date:'2027-02-20',end_date:'2027-02-21'}]);
 assert.equal(filterDirectoryCalendar(fresh,'','2027-02-14').length,0);
 assert.equal(fresh[0].eventStatus,'postponed');assert.equal(fresh[0].title,'New title');
});
