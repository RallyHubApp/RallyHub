// Registration remains private. Explicit organiser commencement releases published fixtures.
export function nextPlayerStage(current, previousState, savedState) {
 if(!savedState?.actualStartedAt)return null;
 if(current==='fixtures'&&!previousState?.actualStartedAt)return 'live';
 if(!['live','knockout','results'].includes(current))return null;
 const matches=savedState.knockoutState?.bracket||[];
 const medalsSaved=matches.some(m=>m.stage==='Final'&&m.result)&&matches.some(m=>m.stage==='3rd'&&m.result);
 if(current!=='results'&&previousState?.status!=='Completed'&&savedState.status==='Completed'&&medalsSaved)return 'results';
 if(current==='live'&&!previousState?.knockoutState&&matches.length)return 'knockout';
 return null;
}
