import TournivalRegistrationSummary from '@/components/tournival/TournivalRegistrationSummary';
import React,{useState} from 'react';
import TenantEvents from './TenantEvents';
import {Link,useSearchParams} from 'react-router-dom';
import {useAuth} from '@/lib/AuthContext';
import ClubActivityPlanner from '@/components/ccc/ClubActivityPlanner';
import ClubOperationsBoard from '@/components/ccc/ClubOperationsBoard';
import ClubHostWorkspace from '@/components/ccc/ClubHostWorkspace';
import ClubPeopleBoard from '@/components/ccc/ClubPeopleBoard';
import ClubGuestBookingCRM from '@/components/ccc/ClubGuestBookingCRM';
import ClubManagementBoard from '@/components/ccc/ClubManagementBoard';
import MemberSessionsRehearsal from '@/components/ccc/MemberSessionsRehearsal';
import {YellowMemberBookingAdmin} from '@/components/ccc/YellowMemberBooking';

const sections=[
 {id:'people',name:'People',description:'Membership, guests, players and club access',links:[['Membership applications','/app/membership'],['Guest booking approvals','/app/guest-bookings'],['Players','/app/players'],['Waiting list','/app/waiting-list']]},
 {id:'activities',name:'Activities',description:'Plan and manage club sessions, clinics and events',links:[['Existing events','/app/events'],['Club Calendar','/app/play'],['Tournaments','/app/tournaments'],['Session bookings','/app/guest-bookings']]},
 {id:'operations',name:'Operations',description:'Host check-in, activity health and finance review',links:[['Guest attendance','/app/guest-bookings'],['Finance summary','/app/finance'],['Club analytics','/app/analytics']]},
 {id:'management',name:'Management',description:'Approved communications, administration and controls',links:[['Communications Centre','/app/communications'],['Tournival communications','/app/communications?source=tournival&tab=Audiences'],['Event communications','/app/communications?source=events&tab=Compose'],['Membership communications','/app/communications?source=membership&tab=Compose'],['Session communications','/app/communications?source=sessions&tab=Compose'],['Guest communications','/app/communications?source=guests&tab=Compose'],['KOTC communications','/app/communications?source=kotc&tab=Compose'],['Administration','/app/admin'],['Learning resources','/app/learn/manage']]}
];
/** Native CCC workspace. Links preserve the existing authoritative workflows. */
export default function ClubCommandCentre(props){
 if(import.meta.env.DEV && props.rehearsalClient) {
  return <main className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6"><h1 className="text-2xl font-bold">Club Command Centre</h1>
   <MemberSessionsRehearsal client={props.rehearsalClient} role="admin"/></main>;
 }
 return <LiveClubCommandCentre/>;
}

function LiveClubCommandCentre(){
 const {user}=useAuth();
 const [eventSetup,setEventSetup]=useState(null);
 const [params,setParams]=useSearchParams();
 const active=sections.some(s=>s.id===params.get('section'))?params.get('section'):'activities';
 const admin=user?.role==='admin';
 const clubAdmin=user?.active_club_role==='club_admin';
 const permitted=admin||clubAdmin;
 // Profile role controls navigation only; every CCC backend action checks live tenant/club grants.
 const tenantId=user?.active_tenant_id,clubId=user?.active_club_id;
 if(import.meta.env.DEV && admin && params.has('booking-rehearsal'))return <YellowMemberBookingAdmin initialRoom={params.get('booking-rehearsal')||''}/>;
 if(!permitted)return <main className="mx-auto max-w-5xl p-5"><h1 className="text-2xl font-bold">Club Command Centre</h1><p role="alert" className="mt-3">Club administrator access required.</p><Link to="/app" className="text-primary underline">Return to dashboard</Link></main>;
 return <main className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6" aria-label="Club Command Centre">
  <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">Club Command Centre</h1><p className="text-sm text-muted-foreground">People · Activities · Operations · Management</p></div><Link to="/app" className="rounded-lg border px-3 py-2 text-sm">Back to dashboard</Link></header>
  {!tenantId||!clubId?<p role="alert" className="rounded-lg border p-3 text-sm">Select an active club to use the Command Centre.</p>:<>
<TournivalRegistrationSummary user={user}/>
   <nav aria-label="Command Centre workspaces" className="grid grid-cols-2 gap-2 md:grid-cols-4">{sections.map(section=><button key={section.id} type="button" aria-current={active===section.id?'page':undefined} onClick={()=>setParams({section:section.id})} className={'rounded-xl border p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary '+(active===section.id?'bg-primary text-primary-foreground':'bg-card hover:bg-muted')}><span className="block font-semibold">{section.name}</span><span className="mt-1 block text-xs opacity-80">{section.description}</span></button>)}</nav>
   <section aria-label={sections.find(x=>x.id===active)?.name+' workspace'} className="space-y-4">
    <div className="rounded-xl border bg-card p-4"><h2 className="text-lg font-semibold">{sections.find(x=>x.id===active)?.name}</h2><p className="mt-1 text-sm text-muted-foreground">{sections.find(x=>x.id===active)?.description}</p><div className="mt-3 flex flex-wrap gap-2">{sections.find(x=>x.id===active)?.links.filter(([name,path])=>admin||!['/app/admin','/app/communications'].includes(path)).map(([name,path])=><Link key={path} to={path} className="rounded-lg border px-3 py-2 text-sm text-primary hover:bg-muted">{name}</Link>)}</div></div>
    {import.meta.env.DEV&&active==='activities'&&admin&&<Link className="inline-flex min-h-11 items-center rounded-lg border border-amber-500 bg-amber-50 px-3 font-semibold text-slate-950" to="/app/club-command-centre?booking-rehearsal">Open Yellow booking rehearsal</Link>}
    {active==='activities'&&permitted&&<><div className="rounded-xl border bg-card p-4"><h3 className="font-semibold">One club event setup</h3><p className="mt-1 text-sm text-muted-foreground">Plan the activity, then continue directly into registration, fees, refunds, artwork and publication. Both stages stay in the Club Command Centre.</p><div className="mt-3 flex gap-2"><button type="button" className="rounded-lg border px-3 py-2" onClick={()=>setEventSetup(null)}>1 · Plan activity</button><button type="button" className="rounded-lg border px-3 py-2" onClick={()=>setEventSetup({id:'manual'})}>2 · Event setup and booking</button></div></div>{eventSetup?<TenantEvents embedded activityPrefill={eventSetup.id==='manual'?null:eventSetup}/>:<ClubActivityPlanner tenantId={tenantId} clubId={clubId} onContinueEvent={setEventSetup}/>}</>}
    {active==='activities'&&!permitted&&<p className="text-sm text-muted-foreground">Activity planning requires an authorised administrator. Existing event and booking tools remain available above.</p>}
    {active==='operations'&&<><ClubHostWorkspace tenantId={tenantId} clubId={clubId}/>{permitted&&<ClubOperationsBoard tenantId={tenantId} clubId={clubId}/>}</>}
    {active==='management'&&permitted&&<ClubManagementBoard tenantId={tenantId} clubId={clubId}/>}
    {active==='management'&&!permitted&&<p className="rounded-lg border p-3 text-sm text-muted-foreground">Management configuration inventory requires administrator access. Existing authorised tools remain available above.</p>}
    {active==='people'&&permitted&&<><ClubGuestBookingCRM tenantId={tenantId} clubId={clubId}/><ClubPeopleBoard tenantId={tenantId} clubId={clubId}/></>}
    {active==='people'&&!permitted&&<p className="rounded-lg border p-3 text-sm text-muted-foreground">Membership and person records remain independent unless explicitly linked. Use the authoritative membership and guest booking workflows above; no automatic contact-based merges are performed.</p>}
   </section>
  </>}
 </main>;
}
