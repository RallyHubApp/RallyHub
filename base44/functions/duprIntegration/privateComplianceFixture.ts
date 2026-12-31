// In-memory synthetic fixtures only. No live data or provider credentials.
export const tenant='tenant1',club='club1',ids=['a','b','c','d'];
export const admin={id:'admin1',role:'admin',active_tenant_id:tenant,active_club_id:club};
export const person=(id:string)=>({id:'u'+id,role:'user',active_tenant_id:tenant,active_club_id:club});
export function fixture(kind:string){
 const scope={tenant_id:tenant,club_id:club};
 const format=({KOTC:'King of the Court',INTERCLUB:'Club Challenge',TOURNIVAL:'Tournival',ROUND_ROBIN:'Round Robin',COMPASS:'Compass Draw',LEGACY:'Single Elimination'} as Record<string,string>)[kind];
 const tournament={id:'event1',tenant_id:tenant,host_club_id:club,format,status:'Completed',name:'Test event',start_date:'2026-12-30',location:'Court',player_ids:ids,competition_engine:'shared_competition_v1',competition_state_id:'state1',competition_init_lock:'lock1'};
 const state={id:'event1',format,status:'Completed',matchFormat:'first_11_by1',sandbox:false,duprEnabled:true,
  matches:[{id:'m1',status:'Completed',team1_player_ids:['a','b'],team2_player_ids:['c','d'],scores:[{team1:11,team2:8}],finishMethod:'normal'}]};
 const ts={status:'Completed',duprEnabled:true,matchFormat:'first_11_by1',rounds:[{roundNumber:1,courts:[{courtNumber:1,teamA:['a','b'],teamB:['c','d']}]}],results:{1:{1:{scoreA:11,scoreB:8}}},knockoutState:{bracket:[{id:'f1',stage:'Final',result:{scoreA:11,scoreB:9},pair1:{player1:{id:'a'},player2:{id:'b'}},pair2:{player1:{id:'c'},player2:{id:'d'}}}]}};
 const data:any={
  Tournament:[tournament],Match:[{id:'m1',tenant_id:tenant,tournament_id:'event1',status:'Completed',team1_player_ids:['a','b'],team2_player_ids:['c','d'],winner_team:'team1',scheduled_time:'2026-12-30T12:00:00Z',scores:[{team1:11,team2:8}]}],CompetitionSession:[{...scope,id:'state1',tournament_id:'event1',engine:'shared_competition_v1',init_lock:'lock1',status:'Completed',state_json:JSON.stringify(state)}],
  TournivalSession:[{...scope,id:'ts1',tournament_id:'event1',status:'Completed',dupr_enabled:true,state_json:JSON.stringify(ts)}],
  KotcSession:[{...scope,id:'event1',name:'Test KOTC',custom_location:'Court',scheduled_start:'2026-12-30T12:00:00Z',status:'completed',scoring_mode:'first_court_to_target',score_target:11,win_by_two:false}],
  KotcRound:[{...scope,id:'r1',session_id:'event1',status:'completed',round_number:1,scoring_profile_json:JSON.stringify({version:1,mode:'first_court_to_target',target:11,winByTwo:false,cap:null})}],
  KotcMatch:[{...scope,id:'m1',session_id:'event1',round_id:'r1',status:'completed',team_a_participant_ids:['a','b'],team_b_participant_ids:['c','d'],team_a_score:11,team_b_score:8,result_method:'normal'}],
  KotcSessionParticipant:ids.map(id=>({...scope,id,session_id:'event1',player_id:id,display_name:id})),
  ClubChallengeEvent:[{id:'challenge1',tenant_id:tenant,host_club_id:club,tournament_id:'event1',status:'completed',draw_version:1,normal_match_type:'points',normal_target_points:11,normal_win_by:1}],
  ClubChallengeParticipant:ids.map(id=>({id,tenant_id:tenant,challenge_event_id:'challenge1',tournament_id:'event1',source_player_id:id,source_person_id:'p'+id,display_name:id})),
  ClubChallengeMatch:[{id:'m1',tenant_id:tenant,challenge_event_id:'challenge1',tournament_id:'event1',draw_version:1,status:'completed',club_a_participant_ids:['a','b'],club_b_participant_ids:['c','d'],score_a:11,score_b:8}],
  Player:ids.map(id=>({...scope,id,person_id:'p'+id,full_name:id})),
  Person:ids.map(id=>({id:'p'+id,tenant_id:tenant,linked_user_id:'u'+id})),
  DuprPlayerUatLink:ids.map((id,i)=>({id:'l'+id,owner_user_id:'u'+id,dupr_id:'ABC00'+i,status:'connected',eligible:true,entitlement_verified_at:'2026-12-30T12:00:00Z',verified_at:'2026-12-30T12:00:00Z'})),
  DuprFormatUatConfig:[],DuprFormatUatConsent:[],DuprUatSubmission:[],ClubUserAccess:[],TournamentUserAccess:[],KotcSessionAccess:[]
 };
 let n=0;
 const entities:any={};
 for(const [name,list] of Object.entries(data) as [string,any[]][]){
  entities[name]={
   filter:async(q:any,_sort:string,limit:number)=>list.filter(row=>Object.entries(q).every(([k,v]:[string,any])=>v&&typeof v==='object'&&'$in' in v?v.$in.includes(row[k]):row[k]===v)).slice(0,limit),
   create:async(x:any)=>{const row={...x,id:'new'+(++n)};list.push(row);return row;},
   updateMany:async(q:any,patch:any)=>{const matching=list.filter(row=>Object.entries(q).every(([k,v]:[string,any])=>v&&typeof v==='object'&&'$eq' in v?(row[k]??null)===v.$eq:row[k]===v));for(const row of matching)Object.assign(row,patch.$set);return {updated:matching.length};},
   update:async(id:string,x:any)=>{const row=list.find(r=>r.id===id);if(!row)throw Error('missing');Object.assign(row,x);return row;}
  };
 }
 return {data,b:{asServiceRole:{entities}}};
}
