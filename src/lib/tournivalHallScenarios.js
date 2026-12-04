import {scheduleTournivalCourts} from './tournivalScheduler.js';
export const hallScenarios=['Welcome','Qualification — four courts','Qualification — court turnover','Quarter-finals','Semi-finals','Final and bronze','Medal ceremony','Spot prize draw','Initial court call-up'];
export function hallScenario(state,index,startedAt=Date.now()){
 if(index==null)return state;
 const bracket=state.knockoutState?.bracket||[];
 const base={...state,spotPrize:{...state.spotPrize,live:false,winners:[]}};
 if(index===7)return {...state,spotPrize:{...state.spotPrize,live:true}};
 if(index===6)return base;
 if(index<=2||index===8){
 let matches=(state.matches||[]).map(m=>({...m,status:'waiting',court:null,result:null,actualMatchStartedAt:null,finishedAt:null}));
 matches=scheduleTournivalCourts(matches,{courts:state.numCourts||4}).matches;
 matches=matches.map(m=>m.status==='playing'?{...m,actualMatchStartedAt:index===8?null:startedAt}:m);
 if(index===2){const m=matches.find(m=>m.status==='playing');const saved=state.matches.find(x=>x.id===m?.id);if(m&&saved?.result)matches=matches.map(x=>x.id===m.id?{...x,status:'completed',court:null,completedCourt:x.court,result:saved.result,finishedAt:startedAt}:x);}
 if(index===2)matches=scheduleTournivalCourts(matches,{courts:state.numCourts||4}).matches;
 return {...base,matches,knockoutState:null};
 }
 const stages=index===3?['QF']:index===4?['SF']:['Final','3rd'];
 return {...base,knockoutState:{...state.knockoutState,bracket:bracket.filter(m=>stages.includes(m.stage)|| (index>=4&&m.stage==='QF') || (index>=5&&m.stage==='SF')).map((m,i)=>stages.includes(m.stage)?({...m,court:m.court||((i%4)+1),result:null,actualMatchStartedAt:startedAt}):m)}};
}
