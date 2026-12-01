import assert from 'node:assert/strict';
let seed=42;const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
for(const spectators of [10,25,50,100]){
 const clients=Array.from({length:24+spectators},(_,i)=>({next:Math.floor(random()*(i<24?3:5)),fail:0,player:i<24,version:-1}));
 let initialPeak=0;let calls=0,reads=0,errors=0,peak=0,unchanged=0,recovered=0;
 for(let t=0;t<10800;t++){
  let burst=0;const revision=Math.floor(t/300);
  for(const c of clients){if(c.next>t)continue;calls++;burst++;
   if((t>=1800&&t<1890)||(t>=5400&&t<5460)){errors++;c.fail++;c.next=t+Math.min(180,30*2**Math.min(c.fail,3))+Math.floor(random()*10);continue;}
   if(c.fail)recovered++;c.fail=0;const same=c.version===revision;if(same)unchanged++;reads+=c.player?(same?4:6):(same?2:3);c.version=revision;c.next=t+30+Math.floor(random()*8);
  }
  if(t<5)initialPeak=Math.max(initialPeak,burst);
  peak=Math.max(peak,t<5?0:burst);
 }
 assert(clients.every(c=>c.fail===0));assert(recovered>=clients.length);console.log({spectators,calls,reads,errors,recovered,unchanged,peakPerSecondAfterInitialLoad:peak,initialPeak});
}
