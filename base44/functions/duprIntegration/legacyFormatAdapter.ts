import {prepareCrossFormat,validPoints} from './crossFormatAdapter.ts';
export const LEGACY_FORMATS=new Set(['Single Elimination','Double Elimination','Consolation (FRLC)','Ladder League','Mixed Doubles','Round Robin','Compass Draw']);
export const LEGACY_RULES=['first_11_by1','first_11_by2','first_15_by1','first_15_by2','first_21_by1','first_21_by2'];
/** Older Match rows have no reliable scoring rule. The organiser must explicitly
 * confirm one for the event; never infer it from the winning score.
 */
export function prepareLegacyFormat(event:any,records:any[],identities:any,rule:string,bestOf:number){
 const matches:any[]=[],excluded:{matchId:string;reason:string}[]=[];
 if(!LEGACY_FORMATS.has(event.format)||!LEGACY_RULES.includes(rule)||![1,3,5].includes(bestOf))
  return {matches,excluded:[{matchId:'*',reason:'scoring_policy_required'}]};
 const count=new Map<string,number>();for(const m of records)count.set(m.id,(count.get(m.id)||0)+1);
 for(const m of records){
  const reject=(reason:string)=>excluded.push({matchId:String(m.id||''),reason});
  if(count.get(m.id)!==1||!Array.isArray(m.scores)||m.scores.length<1||m.scores.length>bestOf){
   reject('invalid_or_duplicate_score');continue;
  }
  let a=0,b=0,invalid=false;
  for(const g of m.scores){
   if(a>Math.floor(bestOf/2)||b>Math.floor(bestOf/2)||!validPoints(g?.team1,g?.team2,rule)){invalid=true;break;}
   if(g.team1>g.team2)a++;else b++;
  }
  const winner=a>b?'team1':'team2';
  if(invalid||Math.max(a,b)!==Math.floor(bestOf/2)+1||m.winner_team!==winner){
   reject('score_or_winner_requires_review');continue;
  }
  const date=String(m.scheduled_time||event.date||'').slice(0,10);
  if(event.format==='Ladder League'&&!m.scheduled_time){reject('match_date_required');continue;}
  const one=prepareCrossFormat({...event,format:'Round Robin',date},[{
   id:m.id,status:m.status,rule,a:m.team1_player_ids,b:m.team2_player_ids,
   scoreA:m.scores[0].team1,scoreB:m.scores[0].team2,method:'normal'
  }],identities);
  if(!one.matches.length){excluded.push(...one.excluded);continue;}
  const candidate=one.matches[0];candidate.bracket=String(m.section||event.format).slice(0,180);
  for(let i=1;i<m.scores.length;i++){
   candidate.teamA['game'+(i+1)]=m.scores[i].team1;
   candidate.teamB['game'+(i+1)]=m.scores[i].team2;
  }
  matches.push(candidate);
 }
 return {matches,excluded};
}
