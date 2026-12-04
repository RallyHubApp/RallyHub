/**
 * Pure Tournival operational forecast. Never mutates match durations, draws,
 * participant eligibility or sporting state.
 */
/** @param {{matches?:any[],courts?:number,minutesPerMatch?:number,changeoverMinutes?:number,venueEndAt?:string,now?:number,actualStartedAt?:string,paused?:boolean}} [options] */
export function forecastTournivalProgress({
 matches = [], courts = 1, minutesPerMatch = 10,
 changeoverMinutes = 3, venueEndAt, now = Date.now(),
 actualStartedAt, paused = false, timed = false, wallNow = now,
} = {}) {
 const maxCourts=Number(courts),duration=Number(minutesPerMatch),change=Number(changeoverMinutes);
 if(!Number.isInteger(maxCourts)||maxCourts<1||!Number.isFinite(duration)||duration<=0||
    !Number.isFinite(change)||change<0)throw Error('Invalid timing assumptions');
 const completed=matches.filter(m=>m.status==='completed');
 const playing=matches.filter(m=>m.status==='playing');
 const waiting=matches.filter(m=>m.status==='waiting');
 const finished=completed.length;
 const total=matches.length;
 const remaining=total-finished;
 // Assign indivisible matches to court availability, rather than averaging work.
 const loads=Array(maxCourts).fill(0);
 for(let i=0;i<playing.length;i++){
   const m=playing[i],start=m.actualMatchStartedAt??(m.calledAt==null?m.startedAt:null);
   const elapsed=Number.isFinite(start)?Math.max(0,wallNow-start)/60000:0;
   loads[i%maxCourts]+=timed?Math.max(0,duration-elapsed):duration;
 }
 for(const m of waiting){
   const i=loads.indexOf(Math.min(...loads));
   loads[i]+=duration+change;
 }
 const residualMinutes=Math.ceil(Math.max(...loads));
 const atMs=Number(now);
 const forecastAt=new Date(atMs+residualMinutes*60000).toISOString();
 const venueMs=venueEndAt?Date.parse(venueEndAt):NaN;
 const hasDeadline=Number.isFinite(venueMs);
 const overrunMinutes=hasDeadline?Math.max(0,Math.ceil((atMs+residualMinutes*60000-venueMs)/60000)):null;
 const startMs=actualStartedAt?Date.parse(actualStartedAt):NaN;
 const elapsedMinutes=Number.isFinite(startMs)?Math.max(0,Math.round((atMs-startMs)/60000)):null;
 const courtUtilisation=maxCourts?Math.round(playing.length/maxCourts*100):0;
 const trend=overrunMinutes>0?'behind':overrunMinutes===0?'on_track':'unknown';
 return {completed:finished,active:playing.length,waiting:waiting.length,total,remaining,
   paused,elapsedMinutes,estimatedRemainingMinutes:residualMinutes,
   projectedEndAt:forecastAt,venueEndAt:hasDeadline?new Date(venueMs).toISOString():null,
   projectedOverrunMinutes:overrunMinutes,courtUtilisationPercent:courtUtilisation,
   status:trend,recoveries:overrunMinutes>0?[
     'Check whether an additional safe, available court can be opened',
     'Review future changeover or break durations with the organiser',
     'Avoid changes to scoring rules unless explicitly approved',
     'Notify participants of revised timings'
   ]:[]};
}

// Booking times are Irish local wall-clock times, independent of host device zone.
export function bookingInstant(date,time){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time||''))return null;
 const target=Date.parse(date+'T'+time+':00Z');
 if(!Number.isFinite(target))return null;
 const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Dublin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 let ms=target;
 for(let i=0;i<3;i++){const p=Object.fromEntries(fmt.formatToParts(ms).map(x=>[x.type,x.value]));ms+=target-Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second+'Z');}
 return ms;
}
export function tournivalBookingClock(tournament,state,wallNow,rehearsal=false){
 const start=bookingInstant(tournament?.start_date,tournament?.event_start_time);
 const end=bookingInstant(tournament?.end_date||tournament?.start_date,tournament?.event_end_time);
 const anchor=Date.parse(state?.actualStartedAt||'');
 const bookedEnd=end!==null&&(start===null||end>start)?end:null;
 const fallbackStart=start??(Number.isFinite(anchor)?anchor:null);
 const deadline=bookedEnd??(Number.isFinite(Date.parse(state?.venueEndAt))?Date.parse(state.venueEndAt):fallbackStart===null?null:fallbackStart+(state?.venueMinutes||180)*60000);
 const finishes=[...(state?.matches||[]),...(state?.knockoutState?.bracket||[])].filter(m=>m.result||m.status==='completed').map(m=>typeof m.finishedAt==='number'?m.finishedAt:Date.parse(m.finishedAt||'')).filter(Number.isFinite);
 const completed=state?.status==='Completed'||state?.status==='completed';
 const effectiveWall=completed&&finishes.length?Math.max(...finishes):wallNow;
 const now=rehearsal&&start!==null&&Number.isFinite(anchor)?start+Math.max(0,effectiveWall-anchor):effectiveWall;
 return {now,deadline:deadline===null?null:new Date(deadline).toISOString(),bookedStart:start,bookedEnd};
}

export function tournivalForecastDuration(state,matches){
 const timed=/^timed_(10|15)$/.exec(state?.matchFormat||'');
 if(timed)return {minutes:Number(timed[1]),timed:true,actual:false};
 const samples=(state?.rehearsal===true?[]:matches).map(m=>({...m,sampleStart:m.actualMatchStartedAt??(m.calledAt==null?m.startedAt:null)})).filter(m=>m.status==='completed'&&Number.isFinite(m.sampleStart)&&Number.isFinite(m.finishedAt)&&m.finishedAt>m.sampleStart).map(m=>(m.finishedAt-m.sampleStart)/60000);
 return {minutes:samples.length?samples.reduce((a,b)=>a+b,0)/samples.length:state?.matchMinutes||15,timed:false,actual:samples.length>0};
}
