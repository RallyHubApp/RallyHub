// Pure Tournival Compass progression. Synced to base44/shared by
// scripts/sync-tournival-compass.mjs; the Node gate enforces exact parity.
export const COMPASS_PLACEMENT_STAGES=['Final','3rd','5th','7th'];

export function isTournivalKnockoutStageMatch(match,stage){
 return !!match&&!!stage&&(match.stage===stage||stage==='Final'&&COMPASS_PLACEMENT_STAGES.includes(match.stage));
}

export function tournivalCompassSetupError({playoffFormat,numCourts,knockoutPairs,players}){
 if(playoffFormat!=='compass')return '';
 if(Number(numCourts)!==4||Number(knockoutPairs)!==8)return 'Compass needs four courts and eight playoff pairs.';
 if(players!==undefined&&Number(players)<16)return 'Compass needs at least 16 checked-in players.';
 return '';
}

function pairIds(pair){return [pair?.player1?.id,pair?.player2?.id];}
const knockoutResult=m=>m.result?.winner==='A'||m.result?.winner==='B';
const winner=m=>m.result.winner==='A'?m.pair1:m.pair2;
const loser=m=>m.result.winner==='A'?m.pair2:m.pair1;
const match=(id,stage,label,first,second,court,path)=>({id,stage,label,pair1:first,pair2:second,result:null,court,compassPath:path});

function allPlayersOnce(matches){
 if(matches.length!==4)return false;
 const ids=matches.flatMap(m=>[...pairIds(m.pair1),...pairIds(m.pair2)]);
 return ids.length===16&&ids.every(id=>typeof id==='string'&&id.length>0)&&new Set(ids).size===16;
}

export function compassKnockoutComplete(knockout){
 if(knockout?.playoffFormat!=='compass')return false;
 const finals=(knockout.bracket||[]).filter(m=>isTournivalKnockoutStageMatch(m,'Final'));
 return finals.length===4&&COMPASS_PLACEMENT_STAGES.every(stage=>finals.some(m=>m.stage===stage&&knockoutResult(m)))&&allPlayersOnce(finals);
}

/** Advances from the current wave only after every court's result is confirmed. */
export function advanceTournivalCompass(knockout,nextBracket=knockout?.bracket){
 if(knockout?.playoffFormat!=='compass')throw Error('Compass is not enabled.');
 const projected={...knockout,bracket:nextBracket};
 const current=nextBracket.filter(m=>isTournivalKnockoutStageMatch(m,knockout.currentStage));
 if(!current.every(knockoutResult)||!['QF','SF'].includes(knockout.currentStage))return projected;
 if(!allPlayersOnce(current))throw Error('Compass requires four matches and all 16 playoff players exactly once per wave.');
 let nextStage,additions;
 if(knockout.currentStage==='QF'){
  nextStage='SF';
  const [a,b,c,d]=current;
  additions=[
   match('SF_0','SF','Cup semi-final 1',winner(a),winner(b),1,'cup'),
   match('SF_1','SF','Cup semi-final 2',winner(c),winner(d),2,'cup'),
   match('compass_plate_sf_0','SF','Plate semi-final 1',loser(a),loser(b),3,'plate'),
   match('compass_plate_sf_1','SF','Plate semi-final 2',loser(c),loser(d),4,'plate'),
  ];
 }else{
  nextStage='Final';
  const cup=current.filter(m=>m.compassPath==='cup'),plate=current.filter(m=>m.compassPath==='plate');
  if(cup.length!==2||plate.length!==2)throw Error('Compass semi-finals need two Cup and two Plate results.');
  additions=[
   match('Final_0','Final','Gold final',winner(cup[0]),winner(cup[1]),1,'cup'),
   match('3rd_0','3rd','Bronze playoff',loser(cup[0]),loser(cup[1]),2,'cup'),
   match('compass_fifth','5th','5th/6th playoff',winner(plate[0]),winner(plate[1]),3,'plate'),
   match('compass_seventh','7th','7th/8th playoff',loser(plate[0]),loser(plate[1]),4,'plate'),
  ];
 }
 if(nextBracket.some(m=>additions.some(a=>a.id===m.id)))throw Error('Compass has already generated the next wave.');
 if(!allPlayersOnce(additions))throw Error('Invalid Compass progression.');
 return {...projected,bracket:[...nextBracket,...additions],currentStage:nextStage};
}
