import {projectSessionAudience} from './memberSessionAudience.mjs';

export const yellowGroupNames={
 mon7:'St Joseph’s · Monday 7pm',mon830:'St Joseph’s · Monday 8:30pm',
 thu7:'St Joseph’s · Thursday 7pm',thu830:'St Joseph’s · Thursday 8:30pm',
 ennistymon:'Ennistymon · Wednesday 7pm and 8pm',corofin:'Corofin · Wednesday',shannon:'Shannon · Tuesday',
};
const fail=message=>{throw Error(message);};
const sameScope=(left,right)=>left.tenantId===right.tenantId&&left.clubId===right.clubId&&left.rehearsalId===right.rehearsalId;

// Only the isolated fixture can call this transition. Changes carry one group
// revision and touch every bound occurrence in the same room write.
export function changeYellowGroup(state,command,fixture){
 if(!state?.room||state.room!==fixture?.rehearsalId||!Object.hasOwn(yellowGroupNames,command?.groupId))
  fail('This practice subgroup is unavailable.');
 const groups=state.groups??[], match=groups.filter(g=>g.id===command.groupId&&sameScope(g,fixture));
 if(match.length!==1||match[0].active!==true)fail('This practice subgroup is unavailable.');
 const group=match[0], revision=group.editRevision??0;
 if(command.revision!==revision)fail('This subgroup changed in another tab. Review the current list and try again.');
 if(!['add','remove','undo'].includes(command.type))fail('Choose a practice subgroup action.');
 const history=state.groupHistory??[], latest=history.findLast(row=>row.groupId===group.id);
 if(command.type==='undo'&&(!latest||latest.type==='undo'||latest.revision!==revision))
  fail('There is no subgroup change to undo.');
 const personId=command.type==='undo'?latest.personId:command.personId;
 if(!Object.hasOwn(fixture.labels,personId))fail('Choose an existing practice member.');
 const nextPresent=command.type==='undo'?!latest.present:command.type==='add';
 const present=group.personIds.includes(personId);
 if(nextPresent===present)return state;
 const nextGroup={...group,personIds:nextPresent?[...group.personIds,personId]:group.personIds.filter(id=>id!==personId),editRevision:revision+1};
 const nextGroups=groups.map(g=>g===group?nextGroup:g);
 return {...state,groups:nextGroups,groupHistory:[...history,{groupId:group.id,personId,present:nextPresent,type:command.type,revision:revision+1,recordedAt:fixture.now}].slice(-60),
  sessions:state.sessions.map(s=>{
   if(s.invitationGroupId!==group.id||!sameScope(s,group))return s;
   const projected=projectSessionAudience(s,nextGroups);
   // Late-added members can use the current invitation in app. Delivery
   // remains a separate scheduled action; existing rows are never reopened.
   const rows=nextPresent&&(s.status!=='scheduled'||s.processed.includes(JSON.stringify(['native-session',s.id,'open'])))&&s.startsAt>fixture.now&&!Object.hasOwn(s.rows,personId)
     ? {...s.rows,[personId]:{personId,status:'invited'}}:s.rows;
   return {...projected,rows,revision:s.revision+1};
  })};
}

export function yellowGroupEditorModel(state,labels){
 return {members:Object.entries(labels).map(([id,label])=>({id,label})).sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true})),
 groups:(state.groups??[]).filter(g=>Object.hasOwn(yellowGroupNames,g.id)).map(g=>{
  const history=(state.groupHistory??[]).filter(row=>row.groupId===g.id);
  return {id:g.id,label:yellowGroupNames[g.id],revision:g.editRevision??0,personIds:g.personIds,canUndo:!!history.length&&history.at(-1).type!=='undo',
    history:history.slice(-6).reverse().map(({type,present,personId,recordedAt})=>({type,present,label:labels[personId],recordedAt}))};
 })};
}
