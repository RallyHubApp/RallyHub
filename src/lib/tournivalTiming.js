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
 const now=rehearsal&&start!==null?(Number.isFinite(anchor)?start+Math.max(0,effectiveWall-anchor):start):effectiveWall;
 return {now,deadline:deadline===null?null:new Date(deadline).toISOString(),bookedStart:start,bookedEnd};
}

export function tournivalForecastDuration(state,matches){
 const timed=/^timed_(10|15)$/.exec(state?.matchFormat||'');
 if(timed)return {minutes:Number(timed[1]),timed:true,actual:false};
 const samples=(state?.rehearsal===true?[]:matches).map(m=>({...m,sampleStart:m.actualMatchStartedAt??(m.calledAt==null?m.startedAt:null)})).filter(m=>m.status==='completed'&&Number.isFinite(m.sampleStart)&&Number.isFinite(m.finishedAt)&&m.finishedAt>m.sampleStart).map(m=>(m.finishedAt-m.sampleStart)/60000);
 return {minutes:samples.length?samples.reduce((a,b)=>a+b,0)/samples.length:state?.matchMinutes||15,timed:false,actual:samples.length>0};
}

// Advisory only: use recorded court activity, never alter sporting state.
export function adaptiveTournivalForecast(state,wallNow,baseMinutes,baseChange,timed=false){
 const courts=state.numCourts||4, qualification=state.matches||[], bracket=state.knockoutState?.bracket||[];
 const stamp=v=>typeof v==='number'?v:Date.parse(v||'');
 const start=m=>stamp(m.actualMatchStartedAt), finish=m=>stamp(m.finishedAt);
 const done=m=>m.status==='completed'||!!m.result;
 const all=[...qualification,...bracket], samples=state.rehearsal?[]:all.filter(m=>done(m)&&Number.isFinite(start(m))&&finish(m)>start(m));
 const durations=samples.map(m=>(finish(m)-start(m))/60000);
 const mean=(a,f)=>a.length?a.reduce((x,y)=>x+y,0)/a.length:f;
 const gaps=[];
 if(!state.rehearsal)for(let c=1;c<=courts;c++){
  const history=all.filter(m=>Number(m.completedCourt||m.court)===c&&Number.isFinite(start(m))).sort((a,b)=>start(a)-start(b));
  for(let i=1;i<history.length;i++){const prev=history[i-1],gap=(start(history[i])-finish(prev))/60000;if(done(prev)&&Number.isFinite(gap)&&gap>=0)gaps.push(gap);}
 }
 const change=mean(gaps,baseChange), average=timed?baseMinutes:mean(durations,baseMinutes);
 const spread=a=>a.length>1?Math.sqrt(mean(a.map(x=>(x-mean(a,0))**2),0)):0;
 const estimate=(conservative)=>{
  const d=average+(conservative&&!timed?Math.max(2,spread(durations)):0), ch=change+(conservative?Math.max(1,spread(gaps)):0);
  const loads=Array(courts).fill(0);
  const allocate=(m,ls,formatTimed=timed,formatDuration=d)=>{
   const c=Number(m.court)-1, started=Number.isFinite(start(m));
   const elapsed=started?Math.max(0,(wallNow-start(m))/60000):0;
   const remaining=started?(formatTimed?Math.max(0,formatDuration-elapsed):Math.max(formatDuration*.25,formatDuration-elapsed)):formatDuration;
   const i=Number.isInteger(c)&&c>=0&&c<courts?c:ls.indexOf(Math.min(...ls));
   ls[i]+=remaining+ch;
  };
  const pending=qualification.filter(m=>!done(m));
  pending.filter(m=>m.court).forEach(m=>allocate(m,loads));
  pending.filter(m=>!m.court).forEach(m=>allocate(m,loads));
  let total=Math.max(...loads);
  const pairs=state.knockoutPairs||8;
  for(let n=pairs;n>=2;n/=2){
   const stage=n===8?'QF':n===4?'SF':'Final', compass=state.playoffFormat==='compass', expected=compass?4:n/2+(n===2&&pairs>=4?1:0);
   const ms=bracket.filter(m=>m.stage===stage||(stage==='Final'&&['3rd','5th','7th'].includes(m.stage)));
   const ls=Array(courts).fill(0);
   const stageSamples=samples.filter(m=>m.stage===stage).map(m=>(finish(m)-start(m))/60000);
   const fmt=state.knockoutMatchFormat||state.matchFormat||'', fixed=/^timed_(10|15)$/.exec(fmt);
   const sd=fixed?Number(fixed[1]):mean(stageSamples,d)+(stageSamples.length&&conservative?Math.max(2,spread(stageSamples)):0);
   ms.filter(m=>!done(m)).forEach(m=>allocate(m,ls,!!fixed,sd));
   for(let i=ms.length;i<expected;i++)allocate({},ls,!!fixed,sd);
   total+=Math.max(...ls);
  }
  return Math.ceil(total);
 };
 return {average,change,matchSamples:durations.length,changeSamples:gaps.length,expectedMinutes:estimate(false),conservativeMinutes:estimate(true)};
}
