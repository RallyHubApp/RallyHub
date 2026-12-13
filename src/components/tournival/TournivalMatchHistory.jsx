import React from 'react';
import {indexTournivalMatches} from '@/lib/tournivalScheduler';
import PlayerSport from './PlayerSport';

export default function TournivalMatchHistory({state,event,playerMap}){
 if(!state)return null;
 const matches=state.matches?.length?state.matches:indexTournivalMatches(state.rounds||[]).map(match=>({
  ...match,result:state.results?.[match.round]?.[match.order+1]
 }));
 const bracket=state.knockoutState?.bracket||[];
 const data={event,playoffFormat:state.knockoutState?.playoffFormat,displayNames:playerMap,allMatches:matches.filter(match=>match.result),bracket:bracket.filter(match=>match.result)};
 return <PlayerSport data={data} tab="results" hostHistory/>;
}
