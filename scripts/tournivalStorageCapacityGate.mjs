import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=(await readFile(new URL('../base44/functions/legacyTournamentManager/rehearsalStorage.ts',import.meta.url),'utf8')).replace(/:Promise<string>|:Promise<any>|:any|:string/g,'');
const {encodeRehearsalPayload,decodeRehearsalPayload}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
for(const count of [20,24,32]){
 const players=Array.from({length:count},(_,i)=>`player-${i.toString().padStart(24,'0')}`);
 const matches=Array.from({length:count+8},(_,i)=>({id:`match-${i}`,teamA:[players[i%count],players[(i+1)%count]],teamB:[players[(i+2)%count],players[(i+3)%count]],status:'completed',result:{scoreA:11,scoreB:i%11},calledAt:1796670000000+i*123456,actualMatchStartedAt:1796670010000+i*123456,finishedAt:1796670600000+i*123456,operationKey:`operation-${i.toString().padStart(36,'0')}`}));
 const state={players,matches,rounds:matches,results:matches,spotPrize:{winners:players.slice(0,9)},revision:93};
 const raw=JSON.stringify(state),encoded=await encodeRehearsalPayload(state);
 assert.ok(raw.length>20000);assert.ok(encoded.length<15000);assert.deepEqual(await decodeRehearsalPayload(encoded),state);assert.deepEqual(await decodeRehearsalPayload(raw),state);
 console.log(`${count} players: ${raw.length} raw / ${encoded.length} compressed characters; exact round trip`);
}
await assert.rejects(encodeRehearsalPayload({test:'capacity'},10),/capacity/);
console.log('PASS capacity guard and legacy JSON compatibility');
