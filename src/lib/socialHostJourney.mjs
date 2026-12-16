export const socialJourneySteps=['Event setup','Seed order','Draw','Score waves','Knockouts','Podium'];
export function socialHostJourney(state,tab,seedConfirmed=false,setupSaved=false){
 const blend=state?.settings.seedMode==='blend';
 const underway=!!state?.current||Number(state?.index||0)>0;
 const kind=state?.waves?.[state.index]?.type;
 const knockout=!!state?.pendingKnockout||!!state?.bracket?.length||!!(kind&&kind!=='qualification');
 const current=!state?(setupSaved?2:1):state.done?6:knockout?5:underway?4:blend&&!seedConfirmed?2:3;
 const tabs={1:'setup',2:'seeds',3:'draw',4:'run',5:state?.done?'knockout':'run',6:'podium'};
 const canVisit=n=>n===1||(n===2&&setupSaved)||!!state&&(n===2||n===3||n===4||n===5&&knockout||n===6&&!!state.done);
 const viewing=!state?(tab==='seeds'&&setupSaved?2:1):tab==='setup'?1:tab==='seeds'?2:tab==='draw'?3:tab==='knockout'?5:tab==='podium'?6:tab==='run'?(knockout?5:4):current;
 const complete=n=>n===2?(blend?seedConfirmed:!!state):n<current||(n===6&&!!state?.done);
 const next=!state?(setupSaved?'Save Seed Order or continue without seeds, then review the draw.':'Enter the event details and player names, then continue to Seed Order.')
  :current===2?'Confirm original seed order to use the 75/25 blend, or use standings only.'
  :current===3?'Review the court assignments and sit-outs, then open Live Scoring.'
  :current===4?(state.current?'Save the court scores when this wave finishes. Confirm the wave to move on.':'Start the next qualifying wave when the courts are ready.')
  :current===5?(state.pendingKnockout?'Review and confirm the knockout draw.':'Play the knockout waves and confirm their court scores.')
  :'All results are in. View and review the podium.';
 return {current,viewing,finished:!!state?.done,tabs,canVisit,complete,next,skipped:n=>n===2&&!!state&&!blend};
}
