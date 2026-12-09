import { saveTournivalSchedule } from './tournivalSchedule.ts';

const row = { id: 'event-1', tenant_id: 'tenant-1', format: 'Tournival', status: 'Registration Open', event_start_time: '19:00', event_end_time: '22:00' };
const request = { startTime: '19:15', endTime: '21:45', expectedStartTime: '19:00', expectedEndTime: '22:00' };
function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`Received ${JSON.stringify(actual)} instead of ${JSON.stringify(expected)}`);
}
Deno.test('updates only the scheduled times in the correct tenant and event', async () => {
  let count = 0;
  const store = { updateMany: async (filter: any, changes: any) => {
    count++;
    equal(filter, { id: 'event-1', tenant_id: 'tenant-1', status: 'Registration Open', event_start_time: '19:00', event_end_time: '22:00' });
    equal(changes, { $set: { event_start_time: '19:15', event_end_time: '21:45' } });
    return { updated: 1 };
  } };
  equal(await saveTournivalSchedule(store, row, request), {status:200,body:{success:true,startTime:'19:15',endTime:'21:45'}});
  equal(count, 1);
});
Deno.test('rejects invalid times, old edits, completed events, or rehearsal before writes', async () => {
  const never = { updateMany: async () => { throw Error('Must not write'); } };
  equal((await saveTournivalSchedule(never, row, {...request, endTime:'18:00'})).status,400);
  equal((await saveTournivalSchedule(never, row, {...request, endTime:'21:45anything'})).status,400);
  equal((await saveTournivalSchedule(never, row, {...request, endTime:''})).status,400);
  equal((await saveTournivalSchedule(never, row, {...request, expectedEndTime:'22:30'})).status,409);
  equal((await saveTournivalSchedule(never, row, {...request, rehearsal:true})).status,409);
  equal((await saveTournivalSchedule(never, {...row,status:'Completed'}, request)).status,409);
  equal((await saveTournivalSchedule(never, {...row,format:'Event'}, request)).status,400);
});
Deno.test('accepts a new event with no times and returns a conflict if another save wins', async () => {
  const empty = {...row, event_start_time:null, event_end_time:null};
  const input = {...request, expectedStartTime:null, expectedEndTime:null};
  equal((await saveTournivalSchedule({updateMany: async () => ({updated:0})},empty,input)).status,409);
  equal((await saveTournivalSchedule({updateMany: async () => ({updated:1})},empty,input)).status,200);
});
