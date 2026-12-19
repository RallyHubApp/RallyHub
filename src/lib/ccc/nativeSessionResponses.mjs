export const responseGroups=[
 {key:'confirmed',label:'Booked',tone:'green',states:['confirmed']},
 {key:'waiting',label:'Waiting list',tone:'blue',states:['waiting','offered']},
 {key:'unanswered',label:'Not answered',tone:'amber',states:['invited']},
 {key:'declined',label:'Declined',tone:'red',states:['declined']},
 {key:'payment',label:'Payment pending',tone:'amber',states:['payment_due','payment_review']},
 {key:'other',label:'Cancelled / expired',tone:'neutral',states:['cancelled','expired']},
];
const byStatus=new Map(responseGroups.flatMap(group=>group.states.map(status=>[status,group.key])));
export function groupSessionResponses(rows){
 const groups=responseGroups.map(g=>({...g,rows:[]}));
 const map=new Map(groups.map(g=>[g.key,g]));
 for(const row of rows??[])map.get(byStatus.get(row.status)??'other').rows.push(row);
 return groups;
}
export function findSessionResponses(groups,selection,query){
 const all=selection==='all'?groups.flatMap(g=>g.rows):groups.find(g=>g.key===selection)?.rows??[];
 const key=String(query??'').trim().normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
 return all.filter(row=>String(row.displayName??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().includes(key))
  .sort((a,b)=>a.displayName.localeCompare(b.displayName,'en-IE',{sensitivity:'base'}));
}
