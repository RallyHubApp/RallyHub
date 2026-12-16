import React from 'react';
import BrandedHostFrame from './BrandedHostFrame';
const tabs=[['registration','My Event'],['fixtures','Fixtures'],['live','Live'],['knockout','Knockout'],['results','Results'],['prizes','Prize Draw'],['info','Event Info'],['venue','Venue & Contact']];
const stages=['registration','fixtures','live','knockout','results'];
export default function BrandedPlayerFrame({event,stage,activeTab,onTab,children,hasResults=false,hasPrizes=false,brand=null,title=null,standings=false,wide=false,hideEmptyInfoTabs=false}){
 const limit=Math.max(0,stages.indexOf(stage));
 const availableTabs=standings?[...tabs.slice(0,4),['standings','Standings'],...tabs.slice(4)]:tabs;
 const playerTabs=availableTabs.filter(([key])=>!hideEmptyInfoTabs||!['registration','info','venue'].includes(key)).filter(([key])=>['venue','info','standings'].includes(key)||(key==='results'&&hasResults)||(key==='prizes'?hasPrizes:stages.indexOf(key)>=0&&stages.indexOf(key)<=limit))
   .map(([key,label])=>({key,label}));
 return <BrandedHostFrame playerMode wide={wide} tenantId="6a9b7790bc4a8d299938bda9"
   clubName={brand?.name||"Clare Pickleball"} brand={brand} title={title||"Christmas Tournival 🎄"}
   subtitle={event?.name||'My Tournament'} activeTab={activeTab} onTab={onTab}
   playerTabs={playerTabs}>
   <div className="space-y-4" data-testid="tournival-player-host-style-frame">{children}</div>
 </BrandedHostFrame>;
}
