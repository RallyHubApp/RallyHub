import React from 'react';
import { AppearanceSelector } from '@/components/appearance/AppearanceControls';
import { BookOpen, Grid2X2, Menu, Play, Users, ChartNoAxesColumn, LogOut, ShieldCheck, Trophy, UserRound, Info, HelpCircle } from 'lucide-react';

// Presentation only: shared by sporting host flows. The caller retains its own sporting commands.
const CLARE_TENANT='6a9b7790bc4a8d299938bda9';
const CLARE_LOGO='https://rallyhub.ie/email-templates/clare-interclub/clare-logo-transparent.png';
export const RALLYHUB_REVERSE_LOGO='https://base44.app/api/apps/6a01dc00702b7dd2a2978c28/files/mp/public/6a01dc00702b7dd2a2978c28/85b0612d8_rallyhub-1fa08c810cc2f349fd52.png';
/** @type {[string,string,import('lucide-react').LucideIcon][]} */
const playerIcons={live:Play,results:Trophy,my_access:UserRound,players:Users,rounds:Grid2X2,scores:ChartNoAxesColumn,event_info:Info,help:HelpCircle};
const actions=[['run','Run',Play],['players','Players',Users],['courts','Courts',Grid2X2],['scores','Scores',ChartNoAxesColumn],['more','More',Menu],['guide','Guide',BookOpen]];

export default function BrandedHostFrame({tenantId,title,subtitle,roundNote,hostName,activeTab,onTab,onSignOut,communicationsUrl,children,playerMode=false,playerTabs=[],hostTabs=null,clubName='',brand=null,wide=false}){
  const clare=!brand&&(String(tenantId)===CLARE_TENANT||/^clare pickleball$/i.test(String(clubName).trim()));
  const maxWidth=wide?'max-w-6xl':'max-w-4xl';
  return <div className={'min-h-screen w-[calc(100%-1rem)] sm:w-[calc(100%-2rem)] mx-auto flex flex-col bg-background text-foreground '+maxWidth} data-testid="sporting-branded-host-frame">
    <header className="bg-card text-card-foreground overflow-hidden rounded-b-xl" data-testid="sporting-host-brand-header">
      <div className={'mx-auto px-3 pt-3 sm:px-5 sm:pt-4 flex items-center gap-3 '+maxWidth}>
        {brand?.logo?<img src={brand.logo} alt={brand.name+' logo'} className="w-28 sm:w-40 h-14 sm:h-20 shrink-0 object-contain"/>:clare&&<img src={CLARE_LOGO} alt="Clare Pickleball logo" className="h-14 w-14 sm:h-20 sm:w-20 shrink-0 object-contain"/>}
        <div className="min-w-0 flex-1"><h1 className="text-lg sm:text-2xl font-black leading-tight text-foreground">{title}</h1><p className="text-[11px] sm:text-sm text-muted-foreground leading-snug mt-1">{subtitle||roundNote||'Session host'}</p>{clare&&<p className="mt-1.5 text-[10px] sm:text-xs font-bold tracking-[.19em] text-foreground">PLAY <span className="text-[#e6b400]">•</span> CONNECT <span className="text-[#e6b400]">•</span> BELONG</p>}</div>
      </div>
      <div className="h-5 sm:h-6 overflow-hidden" aria-hidden="true"><svg viewBox="0 0 600 24" className="w-full h-full" preserveAspectRatio="none"><path d="M0 21 C170 30 340 25 600 0 L600 10 C340 34 170 35 0 23Z" fill={brand?.green||"#f9cb17"}/><path d="M0 24 C170 35 340 30 600 7 L600 24Z" fill={brand?.navy||"#073b74"}/></svg></div>
    </header>
    <nav className="sticky top-0 z-40 bg-[#073b74] text-white shadow-sm rounded-b-lg overflow-hidden" style={brand?{backgroundColor:brand.navy}:undefined} aria-label={playerMode?'Player session navigation':'Session host navigation'} data-testid="sporting-host-mobile-tabs"><div className={'mx-auto flex overflow-x-auto scrollbar-hide px-1 sm:px-3 '+maxWidth}>{(playerMode||hostTabs?(playerMode?playerTabs:hostTabs).map(tab=>[tab.key,tab.label,playerIcons[tab.key]||Info]):actions).map(([key,label,Icon])=><button key={key} type="button" aria-current={activeTab===key?'page':undefined} style={brand&&activeTab===key?{backgroundColor:brand.navy,color:'#fff',boxShadow:'inset 0 -4px 0 '+brand.green}:undefined} onClick={()=>onTab(key)} className={`min-w-[63px] sm:min-w-[90px] flex-1 min-h-[58px] sm:min-h-[62px] px-1.5 flex flex-col items-center justify-center gap-1 text-[11px] sm:text-xs font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-white ${activeTab===key?'bg-[#f9cb17] text-[#081342]':'text-white hover:bg-white/15'}`}><Icon size={18} aria-hidden="true"/>{label}</button>)}</div></nav>
    <div className={'w-full mx-auto px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-foreground '+maxWidth}><span className="inline-flex items-center gap-1 font-semibold"><ShieldCheck size={15} className="text-[#078e48]"/> {playerMode?'Player View':`Session Host Mode · ${hostName||'Authorised host'}`}</span><div className="flex items-center flex-wrap gap-2"><AppearanceSelector compact/>{!playerMode&&communicationsUrl&&<a className="rounded-md border px-3 py-2 font-semibold bg-card text-card-foreground" href={communicationsUrl}>Communications</a>}<button type="button" onClick={onSignOut} className={`${playerMode||!onSignOut?'hidden':'inline-flex'} items-center gap-1 rounded-md border bg-card text-card-foreground px-3 py-2 font-semibold`}><LogOut size={14}/>Sign out</button></div></div>
    <main id="sporting-host-main" className={'w-full min-w-0 mx-auto px-3 sm:px-5 py-3 flex-1 '+maxWidth}>{children}</main>
    <footer className="bg-[#053c56] px-3 py-2 mt-5 mb-3 text-center rounded-xl" data-testid="sporting-host-approved-footer"><a href="https://rallyhub.ie/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 no-underline" aria-label="Powered by RallyHub"><span className="text-[11px] text-white">Powered by</span><img src={brand?.footerLogo||RALLYHUB_REVERSE_LOGO} width="145" alt="RallyHub" className="w-[145px] max-w-[52vw] h-auto object-contain"/></a></footer>
  </div>;
}
