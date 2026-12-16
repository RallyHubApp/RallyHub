const root=document.querySelector('section'), heading=document.querySelector('h1'), status=document.querySelector('[role=status]');
const names={invited:'Invited', waiting:'On waiting list', offered:'Place offered', confirmed:'Booked', cancelled:'Cancelled', payment_due:'Payment required', payment_review:'Payment under review', declined:'Declined'};
const add=(parent,tag,text)=>{const e=document.createElement(tag);e.textContent=text;parent.append(e);return e;};
let busy=false;
async function api(path,body) {
  const response=await fetch('/__journey4_rehearsal/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  if(!response.ok)throw Error(response.status===409?'The session changed. Check the latest places and try again.':'This rehearsal view is unavailable.');
  return response.json();
}
function render(model) {
 heading.textContent=model.role==='admin'?'Club Command Centre rehearsal':'My Sessions';
 root.replaceChildren();
 for(const row of model.sessions){
   const el=add(root,'article','');add(el,'h2',row.title);
   add(el,'p',row.booked+' of '+row.capacity+' booked · '+row.held+' reserved · '+row.waiting+' waiting');
   if(model.role==='admin'){
     const list=add(el,'ul','');for(const r of row.roster)add(list,'li',r.label+' · '+names[r.status]);
     continue;
   }
   add(el,'p',names[row.status]??row.status);
   const actions={invited:[[row.available>0?'Book and pay':'Join waiting list','accept'],['Decline','decline']], offered:[['Claim place','accept'],['Decline','decline']],
      payment_due:[['Complete test payment','pay'],['Cancel booking','cancel']],
      confirmed:[['Cancel booking','cancel']], waiting:[['Leave waiting list','cancel']]};
   for(const [label,type] of actions[row.status]??[]){
     const b=add(el,'button',label);
     b.onclick=async()=>{if(busy)return;busy=true;root.querySelectorAll('button').forEach(x=>x.disabled=true);
       try{const updated=await api('respond',{id:row.id,type,revision:row.revision,operationId:crypto.randomUUID()});
         render(updated);status.textContent='Session updated.';
       }catch(e){busy=false;await load();status.textContent=e.message;}finally{busy=false;}
     };
   }
 }
}
async function load(){if(busy&&document.activeElement?.tagName==='BUTTON')return;try{render(await api('snapshot'));}catch(e){status.textContent=e.message;}}
await load();window.addEventListener('focus',()=>{if(!busy)load();});
