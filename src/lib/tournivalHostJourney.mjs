const released=new Set(['fixtures','live','knockout','results']);
export const tournivalJourneySteps=['Confirm seeds','Prepare draw','Publish draw','Check in & play'];

export function tournivalHostJourney({seedConfirmed,hasFixtures,publication,preparedOnly,groupStageComplete,hasKnockout,completed}={}){
 const published=!!hasFixtures&&released.has(publication);
 const current=!hasFixtures?(seedConfirmed?2:1):published?4:3;
 return {
  current,
  finished:current===4&&completed===true&&publication==='results',
  tabs:{1:'setup',2:hasFixtures?'fixtures':'setup',3:published?'player-preview':'fixtures',
    4:hasKnockout?'knockout':groupStageComplete?'standings':preparedOnly?'registrations':'scores'}
 };
}
