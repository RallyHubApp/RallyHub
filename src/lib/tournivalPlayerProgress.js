// Do not open a registration/fixtures-only link automatically. Once the host
// releases live play, follow confirmed match milestones without another click.
export function nextPlayerStage(current, previousState, savedState) {
 if(!['live','knockout','results'].includes(current)||!savedState?.actualStartedAt)return null;
 const matches=savedState.knockoutState?.bracket||[];
 const medalsSaved=matches.some(m=>m.stage==='Final'&&m.result)&&matches.some(m=>m.stage==='3rd'&&m.result);
 if(current!=='results'&&previousState?.status!=='Completed'&&savedState.status==='Completed'&&medalsSaved)return 'results';
 if(current==='live'&&!previousState?.knockoutState&&matches.length)return 'knockout';
 return null;
}
