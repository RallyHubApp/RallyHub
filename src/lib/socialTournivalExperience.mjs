import {proposeSeedStandingBlendPairs} from './tournivalKnockoutCourtEditor.js';
import {
 generateQualificationFixtures, validateTournivalScore, computeLeaderboard, createKnockoutPairs
} from './tournivalEngine.js';
import {buildKnockoutState} from './tournivalKnockoutDraft.js';
import {advanceTournivalCompass,compassKnockoutComplete,tournivalCompassSetupError} from './tournivalCompass.js';

export const FORMATS={timed:'Timed',first_11_by1:'First to 11, win by one',first_11_by2:'First to 11, win by two',first_15_by1:'First to 15, win by one',first_15_by2:'First to 15, win by two'};
export const DEMO_NAMES=['Alex','Billie','Casey','Dara','Ellis','Frankie','Jamie','Morgan','Riley','Sam'];
export const DEFAULT_SOCIAL={name:'Family Tournival',names:DEMO_NAMES.join('\n'),courts:2,games:4,knockoutPairs:4,playoffFormat:'standard',
 seedMode:'standings',format:'timed',minutes:10,start:'14:00',end:'16:00',prep:10,changeover:2,pointWave:15,medalWave:22};
const integer=(v,min,max)=>Number.isInteger(Number(v))&&String(v).trim()!==''&&Number(v)>=min&&Number(v)<=max;
const clockIn=value=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value||'')?Number(value.slice(0,2))*60+Number(value.slice(3)):null;
export function clockOut(minutes){
 const rounded=Math.round(minutes),day=Math.floor(rounded/1440),m=((rounded%1440)+1440)%1440;
 return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')+(day>0?' (+1 day)':'');
}
export function socialQualificationOptions(players,bookedCourts){
 if(!integer(players,8,16)||!integer(bookedCourts,2,4))return [];
 const courts=Math.min(Number(bookedCourts),Math.floor(players/4)), plans=new Map();
 for(let games=2;games<=6;games++){
  if(players*games%4)continue;
  const waves=Math.ceil(players*games/(4*courts));
  // If two equal-game plans use the same waves, offer more court time.
  plans.set(waves,{waves,games});
 }
 return [...plans.values()];
}
export const SOCIAL_TIMING_KEYS=['minutes','semiMinutes','finalMinutes','pointWave','earlyWave','medalWave','prep','changeover','start','end'];
export function socialTimedMinutes(settings,type){
 return Number((type==='medals'?settings.finalMinutes:type==='semi'||type==='quarter'?settings.semiMinutes:null)||settings.minutes);
}
function socialTiming(form){
 const validStage=v=>v==null||v===''||integer(v,2,60);
 if(!integer(form.minutes,2,60)||!integer(form.pointWave,2,60)||!integer(form.medalWave,2,60)||
    !validStage(form.semiMinutes)||!validStage(form.finalMinutes)||!validStage(form.earlyWave)||
    !integer(form.prep,0,45)||!integer(form.changeover,0,15)||
    !form.start||clockIn(form.start)==null||(form.end&&clockIn(form.end)==null))throw Error('Check the timing and planning values.');
 const copied=Object.fromEntries(SOCIAL_TIMING_KEYS.filter(k=>Object.hasOwn(form,k)).map(k=>[k,k==='start'||k==='end'?form[k]:form[k]===''?'':Number(form[k])]));
 return copied;
}
export function updateSocialTiming(state,updates){
 if(!state||state.done||state.current||state.index!==0||state.pendingKnockout)throw Error('Timing assumptions can only be saved before play starts.');
 if(!updates||typeof updates!=='object'||Array.isArray(updates)||Object.keys(updates).some(k=>!SOCIAL_TIMING_KEYS.includes(k)))throw Error('Only timing assumptions can be changed here.');
 return {...state,settings:{...state.settings,...socialTiming({...state.settings,...updates})}};
}
export function socialKnockoutStageTitle(playoffFormat,type,matches){
 if(playoffFormat==='compass')return {quarter:'Compass quarter-finals',semi:'Cup and Plate semi-finals',medals:'Compass placement finals'}[type];
 return {quarter:'Quarter-finals',semi:'Semi-finals',medals:matches===1?'Final':'Gold final and bronze playoff'}[type];
}
export function makeSocialSetup(form,eventId='practice-event'){
 const names=form.names.split(/\n/).map(x=>x.trim()).filter(Boolean);
 if(names.length<8||names.length>16||new Set(names.map(x=>x.toLowerCase())).size!==names.length||names.some(x=>x.length>40))
  throw Error('Enter 8 to 16 different guest names, one per line.');
 const basis=form.qualificationBasis==='waves'?'waves':'games';
 const options=socialQualificationOptions(names.length,form.courts);
 const chosen=basis==='waves'?options.find(o=>o.waves===Number(form.qualificationWaves)):null;
 if(basis==='waves'&&!chosen)throw Error('Choose a supported wave count that gives everyone the same number of games.');
 const games=chosen?.games??Number(form.games);
 if(!integer(form.courts,2,4)||!integer(games,2,6)||names.length*games%4)
  throw Error('Choose a court and game count that gives everyone the same number of doubles matches.');
 const pairs=Number(form.knockoutPairs);
 const playoffFormat=form.playoffFormat??'standard';
 if(!['standard','compass'].includes(playoffFormat))throw Error('Choose a supported playoff format.');
 const compassError=tournivalCompassSetupError({playoffFormat,numCourts:form.courts,knockoutPairs:pairs,players:names.length});
 if(compassError)throw Error(compassError);
 if(![2,4,8].includes(pairs)||pairs*2>names.length)throw Error('Not enough guests for that knockout format.');
 if(!Object.hasOwn(FORMATS,form.format)||!integer(form.minutes,2,60))throw Error('Choose a scoring format and valid wave duration.');
 if(!integer(form.prep,0,45)||!integer(form.changeover,0,15)||!integer(form.pointWave,2,60)||!integer(form.medalWave,2,60))
  throw Error('Check the time calculator values.');
 if(!form.start||clockIn(form.start)==null||(form.end&&clockIn(form.end)==null))throw Error('Enter a start time and an optional finish time.');
 const guests=Object.fromEntries(names.map((name,i)=>[eventId+':guest-'+(i+1),name]));
 const ids=Object.keys(guests),effectiveCourts=Math.min(Number(form.courts),Math.floor(ids.length/4));
 const rounds=generateQualificationFixtures(ids,effectiveCourts,games);
 if(chosen&&rounds.length!==chosen.waves)throw Error("The draw could not produce the chosen number of fair waves.");
 const timing=socialTiming(form);
 const waves=rounds.map(r=>({title:'Qualification '+r.roundNumber,type:'qualification',round:r.roundNumber,courts:r.courts.map(m=>({
  id:'qualification:'+r.roundNumber+':'+m.courtNumber,court:m.courtNumber,teamA:m.teamA,teamB:m.teamB
 })),bench:r.bench}));
 const slots=playoffFormat==='compass'?[{type:'quarter',matches:4},{type:'semi',matches:4},{type:'medals',matches:4}]:pairs===8?[{type:'quarter',matches:4},{type:'semi',matches:2},{type:'medals',matches:2}]:
  pairs===4?[{type:'semi',matches:2},{type:'medals',matches:2}]:[{type:'medals',matches:1}];
 return {id:eventId,settings:{...form,...timing,games,qualificationBasis:basis,qualificationWaves:rounds.length,seedMode:'standings',name:form.name.trim()||'Social Tournival',playoffFormat,knockoutPairs:pairs,minutes:Number(form.minutes),
  changeover:Number(form.changeover),prep:Number(form.prep),pointWave:Number(form.pointWave),medalWave:Number(form.medalWave)},
  effectiveCourts,guests,ids,rounds,waves,slots,index:0,current:null,results:{},bracket:[],done:false};
}
export function eligiblePilotHost(eventId,grant,accountId,now){
 return !!grant&&grant.eventId===eventId&&grant.accountId===accountId&&grant.role==='host'&&Number(grant.expiresAt)>now;
}
export function startSocialWave(state,nextMinutes,at){
 if(state.done||state.pendingKnockout||state.current||!state.waves[state.index])throw Error('No new wave ready to start.');
 const w=state.waves[state.index];
 const length=state.settings.format==='timed'?Number(nextMinutes??socialTimedMinutes(state.settings,w.type)):null;
 if(length!==null&&!integer(length,2,60))throw Error('Choose between 2 and 60 minutes.');
 return {...state,current:{startedAt:at,endAt:length===null?null:at+length*60000,minutes:length,
  matches:w.courts.map(m=>({...m,endAt:length===null?null:at+length*60000}))}};
}
export function socialScore(format,a,b,serving){
 if([a,b].some(x=>String(x??'').trim()===''||!integer(x,0,99)))throw Error('Enter a whole number for both scores.');
 const scoreA=Number(a),scoreB=Number(b);
 if(format==='timed'&&scoreA===scoreB){
  if(!['A','B'].includes(serving))throw Error('Choose who was serving at the whistle.');
  return {scoreA,scoreB,winner:serving,method:'timed_serving_tiebreak',servingSideAtHorn:serving};
 }
 if(format!=='timed'){
  const check=validateTournivalScore(scoreA,scoreB,format);
  if(!check.valid)throw Error(check.error);
 }
 return {scoreA,scoreB,winner:scoreA>scoreB?'A':'B'};
}
const pairIds=p=>[p.player1.id,p.player2.id];
const ordered=(m,win)=>((m.result.winner==='A')===win)?m.pair1:m.pair2;
export function socialTable(state){
 const results={...state.results};
 for(const m of state.rollingQualification?.matches??[]){
  if(m.status!=='completed')continue;
  const round=state.waves[m.round-1]?.round;
  results[round]={...results[round],[m.plannedCourt]:m.result};
 }
 const table=computeLeaderboard(state.ids,state.rounds,results,state.guests,state.ids);
 if(!state.earlyQualification)return table;
 const compare=(a,b)=>a.played&&b.played?(b.wins*a.played-a.wins*b.played)||(b.diff*a.played-a.diff*b.played)||(b.pf*a.played-a.pf*b.played):b.played-a.played;
 return table.sort(compare);
}
const stageWaves=(state,bracket,type)=>{
 const compass=state.settings.playoffFormat==='compass';
 const label=socialKnockoutStageTitle(state.settings.playoffFormat,type,bracket.length);
 const waves=[];
 for(let i=0;i<bracket.length;i+=state.effectiveCourts)waves.push({title:label+(bracket.length>state.effectiveCourts?' · wave '+(waves.length+1):''),
  type,courts:bracket.slice(i,i+state.effectiveCourts).map((m,j)=>({
   id:m.id,court:j+1,stage:m.stage,...(compass?{label:type==='quarter'?'Quarter-final '+(j+1):m.label,compassPath:m.compassPath}:{}),teamA:pairIds(m.pair1),teamB:pairIds(m.pair2)
  }))});
 return waves;
};
// Save each court authoritatively; publish standings/knockout only on Next.
export function assertSocialCourtWave(state,waveIndex,startedAt,stamp){
 if(!state?.current||state.done||state.index!==waveIndex||state.current.startedAt!==startedAt)throw Error('This wave is no longer active. Reload to review its saved results.');
 if(state.settings.format==='timed'&&(state.current.pausedRemainingMs!=null||!Number.isFinite(state.current.endAt)||state.current.endAt>stamp))throw Error('Wait for the whistle or end the timer before saving scores.');
}
export function saveSocialCourt(state,matchId,score){
 const match=state.waves[state.index]?.courts.find(m=>m.id===matchId);
 if(!match||[...match.teamA,...match.teamB].some(id=>!Object.hasOwn(state.guests,id)))throw Error('Fixture is not in this wave.');
 const result=socialScore(state.settings.format,score?.a,score?.b,score?.serving);
 return {...state,current:{...state.current,savedScores:{...state.current.savedScores,[matchId]:result}}};
}
export function advanceSocialScoredWave(state){
 const courts=state.waves[state.index]?.courts||[],saved=state.current?.savedScores||{};
 if(!courts.length||!courts.every(m=>Object.hasOwn(saved,m.id)))throw Error('Save every court before moving on.');
 return finishSocialWave(state,Object.fromEntries(courts.map(m=>[m.id,{a:saved[m.id].scoreA,b:saved[m.id].scoreB,serving:saved[m.id].servingSideAtHorn}])));
}

export function finishSocialWave(state,inputs){
 if(!state.current||state.done)throw Error('Start the wave before saving scores.');
 const wave=state.waves[state.index];
 const scores=Object.fromEntries(wave.courts.map(m=>{
  if([...m.teamA,...m.teamB].some(id=>!Object.hasOwn(state.guests,id)))throw Error('Fixture is not in this event.');
  const r=inputs[m.id]||{};
  return [m.id,socialScore(state.settings.format,r.a,r.b,r.serving)];
 }));
 const next={...state,index:state.index+1,current:null,waves:state.waves.map((w,i)=>i===state.index?{...w,
   courts:w.courts.map(m=>({...m,result:scores[m.id],endAt:state.current.endAt})),length:state.current.minutes}:w),
  results:{...state.results},bracket:state.bracket.map(m=>scores[m.id]?{...m,result:scores[m.id]}:m)};
 if(wave.type==='qualification'){
  next.results[wave.round]=Object.fromEntries(wave.courts.map(m=>[m.court,scores[m.id]]));
  if(next.index===state.rounds.length){
   return prepareSocialKnockout(next);
  }
 }else if(next.index===next.waves.length){
  if(state.settings.playoffFormat==='compass'){
   if(wave.type==='medals'){
    if(!compassKnockoutComplete({playoffFormat:'compass',bracket:next.bracket}))throw Error('Confirm all four Compass placements before completing.');
    return {...next,done:true};
   }
   const currentStage=wave.type==='quarter'?'QF':'SF';
   const advanced=advanceTournivalCompass({playoffFormat:'compass',currentStage,bracket:next.bracket});
   const additions=advanced.bracket.slice(next.bracket.length);
   if(additions.length!==4)throw Error('Confirm all four Compass court results to move on.');
   return {...next,bracket:advanced.bracket,waves:[...next.waves,...stageWaves(next,additions,wave.type==='quarter'?'semi':'medals')]};
  }
  const winners=next.bracket.filter(m=>m.result&&m.stage===(wave.type==='quarter'?'QF':'SF')).map(m=>ordered(m,true));
  if(wave.type==='quarter'){
   const sf=buildKnockoutState(winners).bracket;
   next.bracket.push(...sf);next.waves.push(...stageWaves(next,sf,'semi'));
  }
  if(wave.type==='semi'){
   const losers=next.bracket.filter(m=>m.result&&m.stage==='SF').map(m=>ordered(m,false));
   const medals=[
    {id:'gold',stage:'Final',pair1:winners[0],pair2:winners[1]},
    {id:'bronze',stage:'3rd',pair1:losers[0],pair2:losers[1]}
   ];
   next.bracket.push(...medals);next.waves.push(...stageWaves(next,medals,'medals'));
  }
  if(wave.type==='medals')next.done=true;
 }
 return next;
}
export function socialPodium(state){
 const gold=state.bracket.find(m=>m.stage==='Final'&&m.result),bronze=state.bracket.find(m=>m.stage==='3rd'&&m.result);
 if(!gold)return [];
 return [['Gold',ordered(gold,true)],['Silver',ordered(gold,false)],...(bronze?[['Bronze',ordered(bronze,true)]]:[])]
  .map(([medal,pair])=>({medal,names:pairIds(pair).map(id=>state.guests[id])}));
}
export function forecastSocial(state,nextMinutes){
 const f=state.settings;
 const plan=[
  ...state.rounds.map(()=>({type:'qualification'})),
  ...state.slots.flatMap(s=>Array.from({length:Math.ceil(s.matches/state.effectiveCourts)},()=>s)),
 ];
 const timed=f.format==='timed', prep=f.prep, breaks=Math.max(0,plan.length-1)*f.changeover;
 const lengths=plan.map((w,i)=>timed?(state.waves[i]?.length??(i===state.index&&state.current?state.current.minutes:i===state.index&&nextMinutes!=null?Number(nextMinutes):socialTimedMinutes(f,w.type))):
  w.type==='medals'?f.medalWave:w.type==='qualification'?f.pointWave:Number(f.earlyWave||f.pointWave));
 const play=lengths.reduce((sum,n)=>sum+n,0),total=play+breaks+prep;
 const start=clockIn(f.start)??0,end=clockIn(f.end),finish=start+total;
 return {waves:plan.length,qualificationWaves:state.rounds.length,knockoutWaves:plan.length-state.rounds.length,play,breaks,prep,total,
  remaining:lengths.slice(state.index).reduce((sum,n)=>sum+n,0)+Math.max(0,plan.length-Math.max(state.index,1))*f.changeover,
  finish:clockOut(finish),headroom:end===null?null:(end<start?end+1440:end)-finish,lengths};
}

export function editSocialQualification(state,allocations){
 if(!state||state.done||!Array.isArray(allocations)||!allocations.length)throw Error('No qualification changes to save.');
 const first=state.index+(state.current?1:0), seen=new Set(), waves=[...state.waves], rounds=[...state.rounds];
 for(const row of allocations){
  const i=row?.index, old=waves[i];
  if(!Number.isInteger(i)||i<first||seen.has(i)||old?.type!=='qualification'||old.courts.some(m=>m.result))throw Error('Only unstarted qualification waves can be edited.');
  seen.add(i);
  if(!Array.isArray(row.players)||row.players.length!==old.courts.length||row.players.some(ids=>!Array.isArray(ids)||ids.length!==4))throw Error('Each court needs four players.');
  const all=row.players.flat();
  if(new Set(all).size!==all.length||all.some(id=>typeof id!=='string'||!state.ids.includes(id)))throw Error('Only different players from this event can be assigned.');
  const bench=state.ids.filter(id=>!all.includes(id));
  const courts=old.courts.map((m,j)=>({...m,teamA:row.players[j].slice(0,2),teamB:row.players[j].slice(2)}));
  waves[i]={...old,courts,bench};
  rounds[i]={...rounds[i],bench,courts:rounds[i].courts.map((m,j)=>({...m,teamA:courts[j].teamA,teamB:courts[j].teamB}))};
 }
 const counts=Object.fromEntries(state.ids.map(id=>[id,0]));
 for(const w of waves.filter(w=>w.type==='qualification'))for(const m of w.courts)for(const id of [...m.teamA,...m.teamB])counts[id]++;
 if(Object.values(counts).some(n=>n!==Number(state.settings.games)))throw Error('Playing time would be unequal. Swap the same players in a second unstarted wave to balance their games before saving.');
 return {...state,waves,rounds};
}

export function adjustSocialClock(state,delta,now){
 const current=state?.current;
 if(state?.settings.format!=='timed'||state.done||!current||![-1,1].includes(delta)||(current.pausedRemainingMs!=null||current.endedEarlyAt!=null||current.endAt-now<=5000))throw Error('The active timer can only be adjusted before its final five seconds.');
 const minutes=current.minutes+delta, endAt=current.endAt+delta*60000;
 if(minutes<2||minutes>60||endAt-now<=5000)throw Error('Choose a duration from 2 to 60 minutes that leaves more than five seconds.');
 return {...state,current:{...current,minutes,endAt,matches:current.matches.map(m=>({...m,endAt}))}};
}

export function socialClockControl(state,action,now,{waveStartedAt,confirmed}={}){
 const c=state?.current;
 if(state?.settings.format!=='timed'||state.done||!c||c.startedAt!==waveStartedAt||
    !Number.isSafeInteger(now)||now<c.startedAt||!Number.isSafeInteger(c.endAt))throw Error('Open the current timed wave first.');
 const paused=c.pausedRemainingMs!=null, left=paused?c.pausedRemainingMs:c.endAt-now;
 if(c.endedEarlyAt!=null||left<=0)throw Error('The timer has already ended. Save the scores.');
 let updated;
 if(action==='pause_clock'&&!paused&&left>5000)updated={...c,pausedRemainingMs:left};
 else if(action==='resume_clock'&&paused)updated={...c,pausedRemainingMs:null,endAt:now+left};
 else if(action==='end_clock_early'&&confirmed===true)updated={...c,pausedRemainingMs:null,endAt:now,endedEarlyAt:now};
 else throw Error('This timer action is not available.');
 return {...state,current:{...updated,matches:c.matches.map(m=>({...m,endAt:updated.endAt}))}};
}

export function prepareSocialKnockout(state){
 const size=state.settings.knockoutPairs*2, eligible=socialTable(state).filter(p=>p.played>0);
 if(eligible.length<size)throw Error('Only '+eligible.length+' players have scores. Play another qualification wave before this knockout.');
 const ranks=eligible.slice(0,size);
 const seedMode=effectiveSocialSeedMode(state);
 const pairs=seedMode==='blend'?proposeSeedStandingBlendPairs(ranks,state.originalSeedOrder):createKnockoutPairs(ranks,[]);
 const draft=buildKnockoutState(pairs,[],undefined,state.settings.playoffFormat).bracket;
 return {...state,pendingKnockout:{draft,qualifiers:ranks.map(p=>p.id),seedMode}};
}

export function earlySocialQualification(state,confirmed){
 if(!state||state.done||state.current||state.pendingKnockout||state.index<1||state.index>=state.rounds.length||confirmed!==true)throw Error('Finish and save the active wave, then confirm to end qualification early.');
 if(state.waves.slice(0,state.index).some(w=>w.type!=='qualification'||w.courts.some(m=>!m.result)))throw Error('Every completed wave needs saved scores.');
 return prepareSocialKnockout({...state,earlyQualification:true,waves:state.waves.slice(0,state.index),rounds:state.rounds.slice(0,state.index)});
}
export function publishSocialKnockout(state,players){
 if(!state?.pendingKnockout||state.current||state.done)throw Error('There is no knockout draft to publish.');
 if(needsSocialKnockoutRebuild(state))throw Error('Rebuild this unconfirmed legacy draft from standings before publishing.');
 const {draft,qualifiers}=state.pendingKnockout;
 if(!Array.isArray(players)||players.length!==draft.length||players.some(p=>!Array.isArray(p)||p.length!==4))throw Error('The knockout needs four players on each court.');
 const all=players.flat();
 if(new Set(all).size!==qualifiers.length||all.length!==qualifiers.length||all.some(id=>!qualifiers.includes(id)))throw Error('Use each eligible qualifier exactly once.');
 const bracket=draft.map((m,i)=>{
  const pair=(old,j)=>({...old,player1:{id:players[i][j],name:state.guests[players[i][j]]},player2:{id:players[i][j+1],name:state.guests[players[i][j+1]]}});
  return {...m,pair1:pair(m.pair1,0),pair2:pair(m.pair2,2)};
 });
 return {...state,pendingKnockout:null,bracket,waves:[...state.waves,...stageWaves(state,bracket,state.slots[0].type)]};
}

const socialSeedRoster=state=>JSON.stringify(state.ids.map(id=>[id,state.guests[id]]));
function exactSocialRoster(state,order){
 return Array.isArray(order)&&order.length===state.ids.length&&new Set(order).size===order.length&&order.every(id=>typeof id==='string'&&state.ids.includes(id));
}
export function socialSeedsConfirmed(state){
 return !!state&&state.confirmedSeedRoster===socialSeedRoster(state)&&exactSocialRoster(state,state.originalSeedOrder);
}
export function effectiveSocialSeedMode(state){
 return state?.settings.seedMode==='blend'&&socialSeedsConfirmed(state)?'blend':'standings';
}
function socialSeedsEditable(state){
 return !!state&&!state.current&&!state.done&&!state.pendingKnockout&&state.index===0;
}
export function confirmSocialSeeds(state,ranked,reviewed,confirmed){
 if(!socialSeedsEditable(state))throw Error('Confirm original seeds before starting qualification.');
 if(confirmed!==true||!exactSocialRoster(state,ranked)||!exactSocialRoster(state,reviewed))throw Error('Confirm a distinct, reviewed seed for every event player.');
 return {...state,originalSeedOrder:[...ranked],confirmedSeedRoster:socialSeedRoster(state)};
}
export function changeSocialSeedMode(state,mode){
 if(!socialSeedsEditable(state)||!['standings','blend'].includes(mode))throw Error('Choose a knockout seeding rule before starting qualification.');
 if(mode==='blend'&&!socialSeedsConfirmed(state))throw Error('Confirm the manual seed order before enabling the 75/25 blend.');
 return {...state,settings:{...state.settings,seedMode:mode}};
}
export function needsSocialKnockoutRebuild(state){
 return !!state?.pendingKnockout&&((state.pendingKnockout.seedMode==='blend'&&!socialSeedsConfirmed(state))||
  (!state.pendingKnockout.seedMode&&state.settings.seedMode==='blend'&&!socialSeedsConfirmed(state)));
}
export function rebuildSocialKnockoutFromStandings(state,confirmed){
 if(confirmed!==true||!needsSocialKnockoutRebuild(state)||state.current||state.done)throw Error('Only an unconfirmed, unpublished knockout draft can be rebuilt.');
 return prepareSocialKnockout({...state,settings:{...state.settings,seedMode:'standings'}});
}
