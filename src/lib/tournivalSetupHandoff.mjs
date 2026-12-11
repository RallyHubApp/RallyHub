const eventId = id => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id) ? id : '';
const allowedStep = step => ['setup','communications','registrations'].includes(step) ? step : 'setup';

// Transfer only the saved event identifier. Never use an arbitrary return URL
// or copy temporary form data, host credentials or player links between modules.
export function tournivalSetupPath(id,step='setup',{fromEvents=false}={}){
 const safe=eventId(id);
 if(!safe)return null;
 const query=new URLSearchParams({setupStep:allowedStep(step)});
 if(fromEvents&&step!=='setup')query.set('back','events');
 return '/app/tournaments/'+safe+'?'+query.toString();
}
export function eventDetailsPath(id){
 const safe=eventId(id);
 return safe?'/app/events?'+new URLSearchParams({editEvent:safe}).toString():null;
}
export function tournivalSetupEntry(search,state={}){
 if(state?.actualStartedAt||state?.knockoutState||['Completed','Cancelled'].includes(state?.status))return {step:null,backToEvents:false};
 const query=new URLSearchParams(search||'');
 const step=query.get('setupStep');
 if(!step||step!==allowedStep(step))return {step:null,backToEvents:false};
 return {step,backToEvents:step!=='setup'&&query.get('back')==='events'};
}
