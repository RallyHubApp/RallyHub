const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
const clean=v=>typeof v==='string'?v.trim().replace(/[\x00-\x1F\x7F]/g,'').slice(0,100):'';
export function projectVolunteerTasks(session,{host,personId,names=new Map()}={}){
 return (session.volunteerTasks??[]).map(t=>({
  id:t.id,title:t.title,capacity:t.capacity,filled:t.volunteers.length,closed:t.closed,
  joined:!!personId&&t.volunteers.includes(personId),
  ...(host?{volunteers:t.volunteers.map(id=>({personId:id,name:names.get(id)??'Name unavailable'}))}:{}),
 }));
}
export function changeVolunteerTasks(session,input,{host,personId,accountId,now,rehearsalId}){
 if(!session?.active||session.cancelled||!token(accountId)||!token(input?.operationId)||
    !Number.isSafeInteger(now)||now<session.updatedAt||now>=session.startsAt+86400000||
    rehearsalId!==session.rehearsalId)return {status:'not_available'};
 const op=JSON.stringify(['volunteer',accountId,input.operationId]);
 if(session.processed.includes(op))return {status:'already_saved'};
 if(input.revision!==session.revision)return {status:'conflict'};
 const tasks=structuredClone(session.volunteerTasks??[]);
 const task=tasks.find(t=>t.id===input.taskId);
 switch(input.type){
  case 'create':{
   const title=clean(input.title), capacity=input.capacity;
   if(!host||!title||!Number.isSafeInteger(capacity)||capacity<1||capacity>12||tasks.length>=30)return {status:'not_available'};
   if(tasks.some(t=>!t.closed&&t.title.toLowerCase()===title.toLowerCase()))return {status:'already_exists'};
   tasks.push({id:input.operationId,title,capacity,closed:false,volunteers:[]});
   break;
  }
  case 'close':
   if(!host||!task||task.closed)return {status:'not_available'};
   task.closed=true;break;
  case 'join':
   if(host||!token(personId)||!task||task.closed)return {status:'not_available'};
   if(task.volunteers.includes(personId))return {status:'already_saved'};
   if(task.volunteers.length>=task.capacity)return {status:'task_full'};
   task.volunteers.push(personId);break;
  case 'release':
   if(host||!token(personId)||!task||!task.volunteers.includes(personId))return {status:'not_available'};
   task.volunteers=task.volunteers.filter(id=>id!==personId);break;
  default:return {status:'not_available'};
 }
 return {status:'saved',next:{...session,volunteerTasks:tasks,processed:[...session.processed,op],revision:session.revision+1,updatedAt:now}};
}
