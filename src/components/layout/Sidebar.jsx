import { pendingDirectoryCountKey } from '@/lib/directoryReadPolicy';
import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { 
  LayoutDashboard, Users, Trophy, Crown,
  BarChart3, X, ChevronRight, UserCircle, Shield, MapPin, CalendarCheck, ContactRound, ClipboardList,
  CalendarDays, BookOpen, Home, MessageCircle, WalletCards, ShieldCheck, Megaphone
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';
import useKotcRole from '@/hooks/useKotcRole';
import useMemberMessageUnread from '@/hooks/useMemberMessageUnread';
import useEventActionCount from '@/hooks/useEventActionCount';

const LOGO_URL = '/assets/brand/rallyhub-app-icon-approved.png';

const navItems = [
  { path: '/app', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/app/players', label: 'Players', icon: Users },
  { path: '/app/tournaments', label: 'Tournaments', icon: Trophy },
  { path: '/app/leaderboard', label: 'Club Leaderboard', icon: Crown },
  { path: '/app/analytics', label: 'Analytics', icon: BarChart3 },
];

export default function Sidebar({ isOpen, onToggle }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { role } = useKotcRole();
  const canAccessAdmin = user?.role === 'admin';
  const canManageMembership = user?.role === 'admin' || user?.active_club_role === 'club_admin';
  const isMemberExperience = !!user?.id && user?.role !== 'admin' && user?.active_club_role !== 'club_admin';
  const isSuperAdmin = role === 'super_admin';
  const adminParams = new URLSearchParams(location.search);
  const currentAdminTab = adminParams.get('tab');
  const inDirectoryApprovalQueue = currentAdminTab === 'directory' && adminParams.get('focus') === 'pending-actions';
  const directoryWorkspaceTabs = new Set(['directory-command','directory-crm','directory','directory-contacts','directory-players','directory-analytics','directory-campaigns','directory-governance']);
  const inDirectoryWorkspace = location.pathname === '/app/admin' && directoryWorkspaceTabs.has(currentAdminTab);
  const inApprovalWorkspace = location.pathname === '/app/admin' && (!currentAdminTab || ['linking','approvals'].includes(currentAdminTab));
  const { data: memberMessageUnread = 0 } = useMemberMessageUnread({enabled: !inApprovalWorkspace});
  const {data:pendingEventActionCount=0}=useEventActionCount(user,{enabled:location.pathname === '/app/events'});
  const {data:membershipAttentionCount=0,isError:membershipAttentionError}=useQuery({
    queryKey:['membership-application-attention-count',user?.active_tenant_id,user?.active_club_id],
    enabled:!inApprovalWorkspace&&!inDirectoryWorkspace&&canManageMembership&&!!user?.active_tenant_id&&!!user?.active_club_id,
    queryFn:async()=>{const res=await base44.functions.invoke('membershipApplication',{action:'admin_count'});if(res.data?.error||res.data?.success===false)throw Error(res.data?.error||'Membership count unavailable');return {approvalCount:Number(res.data?.approvalCount||0),paymentFollowUpCount:Number(res.data?.paymentFollowUpCount??res.data?.pendingCount??0)}},
    select:data=>Number(data.approvalCount||0)+Number(data.paymentFollowUpCount||0),
    retry:false,staleTime:5*60_000,refetchInterval:false,refetchOnWindowFocus:false
  });
  const memberNavItems = [
    { path: '/app', label: 'Home', icon: Home },
    { path: '/app/play', label: 'Calendar', icon: CalendarDays },
    { path: '/app/venues', label: 'Venues', icon: MapPin },
    { path: '/app/messages', label: 'Messages', icon: MessageCircle, messages: true },
    { path: '/app/learn', label: 'Learn', icon: BookOpen },
    { path: '/app/my-profile', label: 'Me', icon: UserCircle },
  ]; 
  const superAdminNavItems = [
    { path: '/app', label: 'Dashboard', icon: LayoutDashboard, section: 'SUPER ADMIN' },
    { path: '/app/club-command-centre', label: 'Club Command Centre', icon: ClipboardList, section: 'CLUB OPERATIONS' },
    { path: '/app/admin', label: 'Admin Panel', icon: Shield, admin: true, section: 'SUPER ADMIN' },
    { path: '/app/admin?tab=control-library', label: 'Control Library', icon: BookOpen, controlLibrary: true, section: 'SUPER ADMIN' },
    { path: '/app/admin?tab=directory-command', label: 'Directory Command Centre', icon: Shield, directoryAdmin: true, section: 'SUPER ADMIN' },
    { path: '/app/communications', label: 'Communications', icon: MessageCircle, section: 'SUPER ADMIN' },
    { path: '/directory', label: 'Public Directory', icon: MapPin, section: 'SUPER ADMIN' },
    { path: '/app/messages', label: 'Member Messages', icon: MessageCircle, messages: true, section: 'CLUB OPERATIONS' },
    { path: '/app/membership', label: 'Membership', icon: ContactRound, membershipActions: true, section: 'CLUB OPERATIONS' },
    { path: '/app/finance', label: 'Finance Summary', icon: WalletCards, section: 'CLUB OPERATIONS' },
    { path: '/app/waiting-list', label: 'Waiting List', icon: ClipboardList, section: 'CLUB OPERATIONS' },
    { path: '/app/players', label: 'Players', icon: Users, section: 'CLUB OPERATIONS' },
    { path: '/app/guest-bookings', label: 'Session Bookings', icon: CalendarCheck, bookingApprovals: true, section: 'CLUB OPERATIONS' },
    { path: '/app/events', label: 'Events', icon: CalendarDays, eventActions: true, section: 'CLUB OPERATIONS' },
    { path: '/app/tournaments', label: 'Tournaments', icon: Trophy, section: 'CLUB OPERATIONS' },
    { path: '/app/trials', label: 'Club Trials', icon: ClipboardList, section: 'CLUB OPERATIONS' },
    { path: '/app/leaderboard', label: 'Club Leaderboard', icon: Crown, section: 'CLUB OPERATIONS' },
    { path: '/app/learn/manage', label: 'Learn', icon: BookOpen, section: 'CLUB OPERATIONS' },
    { path: '/app/analytics', label: 'Analytics', icon: BarChart3, section: 'CLUB OPERATIONS' },
    { path: '/app/my-profile', label: 'My Profile', icon: UserCircle, section: 'ACCOUNT' }
  ];
  const directoryWorkspaceNavItems = [
    { path:'/app/admin?tab=directory-command', label:'Directory Overview', icon:LayoutDashboard, directoryAdmin:true, section:'DIRECTORY COMMAND CENTRE' },
    { path:'/app/admin?tab=directory-crm', label:'People & CRM', icon:ContactRound, section:'DIRECTORY COMMAND CENTRE' },
    { path:'/app/admin?tab=directory', label:'Listings & Claims', icon:ShieldCheck, section:'DIRECTORY COMMAND CENTRE' },
    { path:'/app/admin?tab=directory-contacts', label:'Owners & Editors', icon:Users, section:'DIRECTORY COMMAND CENTRE' },
    { path:'/app/admin?tab=directory-players', label:'Player Network', icon:Users, section:'DIRECTORY COMMAND CENTRE' },
    { path:'/app/admin?tab=directory-analytics', label:'Directory Analytics', icon:BarChart3, section:'DIRECTORY COMMAND CENTRE' },
    { path:'/app/admin?tab=directory-campaigns', label:'Campaigns & Consent', icon:Megaphone, section:'DIRECTORY COMMAND CENTRE' },
    { path:'/app/admin?tab=directory-governance', label:'Governance & Export', icon:Shield, section:'DIRECTORY COMMAND CENTRE' },
  ];
  const mainNavItems = inDirectoryWorkspace && isSuperAdmin ? directoryWorkspaceNavItems : isMemberExperience ? memberNavItems : isSuperAdmin ? superAdminNavItems : [
    navItems[0],
    ...(canAccessAdmin ? [{ path: '/app/messages', label: 'Member Messages', icon: MessageCircle, messages: true }] : []),
    ...(canManageMembership ? [
      { path: '/app/club-command-centre', label: 'Club Command Centre', icon: ClipboardList },
      { path: '/app/membership', label: 'Membership', icon: ContactRound, membershipActions: true },
      { path: '/app/finance', label: 'Finance Summary', icon: WalletCards },
      { path: '/app/waiting-list', label: 'Waiting List', icon: ClipboardList },
      { path: '/app/events', label: 'Events', icon: CalendarDays, eventActions: true },
      { path: '/app/learn/manage', label: 'Learn Resources', icon: BookOpen }
    ] : []),
    ...navItems.slice(1)
  ];

  const { data: pendingApprovalCount = 0 } = useQuery({
    queryKey: ['pending-approval-count'],
    queryFn: async () => {
      const res = await base44.functions.invoke('adminUserTools', { action: 'pending_approval_count' });
      if (res.data?.error) throw new Error(res.data.error);
      return Number(res.data?.pendingCount || 0);
    },
    enabled: !inApprovalWorkspace && canAccessAdmin && !inDirectoryWorkspace,
    staleTime:5*60_000,refetchInterval:false,refetchOnWindowFocus:false
  });

  const { data: pendingBookingApprovalCount = 0 } = useQuery({
    queryKey: ['guest-access-requests', 'pending-count', user?.active_tenant_id, user?.active_club_id],
    queryFn: async () => {
      const res = await base44.functions.invoke('guestAccessJourney', { action: 'admin_pending_count' });
      if (res.data?.error) throw new Error(res.data.error);
      return Number(res.data?.pendingCount || 0);
    },
    enabled: !inApprovalWorkspace && canAccessAdmin && !inDirectoryWorkspace && !!user?.active_tenant_id && !!user?.active_club_id,
    staleTime:5*60_000,refetchInterval:false,refetchOnWindowFocus:false
  });

  const { data: directoryEnquiryAlertCount = 0 } = useQuery({
    queryKey: ['directory-inbox-alert-count'],
    queryFn: async () => {
      const res = await base44.functions.invoke('directoryEnquiryAdmin', {action:'admin_inbox'});
      if (res.data?.success !== true) throw new Error(res.data?.error || 'Directory inbox unavailable');
      return (res.data.enquiries || []).filter(row => row.followupStatus !== 'resolved').length;
    },
    enabled: isSuperAdmin && inDirectoryWorkspace && currentAdminTab === 'directory-crm',
    retry:false,staleTime:5*60_000,refetchInterval:false,refetchOnWindowFocus:false,
  });

  const { data: pendingDirectoryAdminCount = 0 } = useQuery({
    queryKey: pendingDirectoryCountKey(user?.id),
    queryFn: async () => {
      const res = await base44.functions.invoke('directoryClaim', { action: 'pending_admin_count' });
      if (res.data?.error) throw new Error(res.data.error);
      return Number(res.data?.pendingCount || 0);
    },
    enabled: canAccessAdmin && isSuperAdmin && inDirectoryWorkspace && !inDirectoryApprovalQueue,
    retry:false,staleTime:5*60_000,refetchInterval:false,refetchOnWindowFocus:false
  });

  return (
    <>
      {/* Mobile overlay */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-40 lg:hidden"
            onClick={onToggle}
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside className={cn(
        "fixed top-0 left-0 h-[100dvh] z-50 w-[min(88vw,18rem)] lg:w-64 bg-sidebar border-r border-sidebar-border flex flex-col overflow-hidden transition-transform duration-300",
        "lg:translate-x-0",
        isOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        {/* Logo */}
        <div className="h-16 flex items-center justify-between px-5 border-b border-sidebar-border">
          <Link to="/app" className="flex items-center gap-2.5">
            <img 
              src={LOGO_URL} 
              alt="RallyHub" 
              className="h-9 w-9 rounded-none"
            />
            <div className="leading-tight">
              <span className="block font-black text-base text-foreground tracking-tight">RallyHub</span>
              {isSuperAdmin && <span className="block mt-0.5 text-[9px] font-black tracking-[0.14em] text-primary">SUPER ADMIN</span>}
            </div>
          </Link>
          <button onClick={onToggle} className="lg:hidden text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain py-3 px-3 space-y-1 [scrollbar-width:thin]">
          {mainNavItems.map((item, index) => {
            const directoryAdmin = item.directoryAdmin || item.path === '/app/admin?tab=directory-command';
            const adminPanel = item.path === '/app/admin';
            const controlLibrary = item.controlLibrary || item.path === '/app/admin?tab=control-library';
            const isActive = item.path === '/app'
              ? location.pathname === '/app' || location.pathname === '/app/'
              : directoryAdmin
                ? location.pathname === '/app/admin' && currentAdminTab === 'directory-command'
                : adminPanel
                  ? location.pathname === '/app/admin' && !currentAdminTab
                  : controlLibrary
                    ? location.pathname === '/app/admin' && currentAdminTab === 'control-library'
                    : item.path.startsWith('/app/admin?tab=') ? location.pathname === '/app/admin' && currentAdminTab === new URLSearchParams(item.path.split('?')[1]).get('tab') : location.pathname.startsWith(item.path);
            const showSection = isSuperAdmin && item.section && (index === 0 || mainNavItems[index - 1]?.section !== item.section);
            return (
              <React.Fragment key={item.path}>
                {showSection && (
                  <div className={cn("px-3 pb-1 text-[10px] font-black tracking-[0.16em] text-muted-foreground/70", index > 0 && "pt-4")}>
                    {item.section}
                  </div>
                )}
                <Link
                  to={item.path}
                  onClick={(event) => {
                    if (directoryAdmin) {
                      event.preventDefault();
                      navigate('/app/admin?tab=directory-command');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                    if (window.innerWidth < 1024) onToggle();
                  }}
                  className={cn(
                    "flex min-h-10 items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 group",
                    isActive
                      ? adminPanel ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary glow-green-sm"
                      : adminPanel ? "text-muted-foreground hover:text-destructive hover:bg-destructive/5" : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                  )}
                >
                  <item.icon className={cn("w-4.5 h-4.5 shrink-0", isActive && !adminPanel && "text-primary")} />
                  <span className="truncate">{item.label}</span>
                  {item.messages && memberMessageUnread > 0 && (
                    <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-destructive text-destructive-foreground text-[10px] font-black flex items-center justify-center">{memberMessageUnread > 99 ? '99+' : memberMessageUnread}</span>
                  )}
                  {item.membershipActions && (membershipAttentionCount > 0 || membershipAttentionError) && <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-destructive text-destructive-foreground text-[10px] font-black flex items-center justify-center" aria-label={membershipAttentionError?"Membership notification count unavailable":`${membershipAttentionCount} membership actions awaiting attention`}>{membershipAttentionError?"!":membershipAttentionCount>99?"99+":membershipAttentionCount}</span>}
                {item.eventActions && pendingEventActionCount > 0 && <span className="ml-auto rounded-full bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground">{pendingEventActionCount}</span>}
                {item.bookingApprovals && pendingBookingApprovalCount > 0 && (
                    <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-destructive text-destructive-foreground text-[10px] font-black flex items-center justify-center" aria-label={`${pendingBookingApprovalCount} session booking request${pendingBookingApprovalCount === 1 ? '' : 's'} awaiting approval`} title={`${pendingBookingApprovalCount} session booking request${pendingBookingApprovalCount === 1 ? '' : 's'} awaiting approval`}>{pendingBookingApprovalCount > 99 ? '99+' : pendingBookingApprovalCount}</span>
                  )}
                  {item.path === '/app/admin?tab=directory-crm' && directoryEnquiryAlertCount > 0 && <span className="ml-auto min-w-5 rounded-full bg-amber-400 px-1.5 text-center text-[11px] font-black text-black" aria-label={`${directoryEnquiryAlertCount} outstanding Directory enquiries`}>{directoryEnquiryAlertCount}</span>}
                  {directoryAdmin && pendingDirectoryAdminCount > 0 && (
                    <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-amber-400 text-black text-[11px] font-black flex items-center justify-center">{pendingDirectoryAdminCount}</span>
                  )}
                  {adminPanel && pendingApprovalCount > 0 && (
                    <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-amber-400 text-black text-[11px] font-black flex items-center justify-center">{pendingApprovalCount}</span>
                  )}
                  {isActive && !item.messages && !item.bookingApprovals && !directoryAdmin && !adminPanel && (
                    <ChevronRight className="w-3.5 h-3.5 ml-auto text-primary/60 shrink-0" />
                  )}
                </Link>
              </React.Fragment>
            );
          })}
        </nav>

        {inDirectoryWorkspace && isSuperAdmin && <div className="border-t border-sidebar-border p-3 space-y-2">
          <Link to="/app/admin?tab=linking" onClick={()=>{if(window.innerWidth<1024)onToggle();}} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold hover:bg-secondary"><ChevronRight className="h-4 w-4 rotate-180"/> Switch to RallyHub / Club Admin</Link>
          <Link to="/directory" onClick={()=>{if(window.innerWidth<1024)onToggle();}} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-secondary"><MapPin className="h-4 w-4"/> View public Directory</Link>
        </div>}
        {/* Bottom links */}
        <div className="px-3 pb-2 space-y-1">
          {!inDirectoryWorkspace && !isMemberExperience && !isSuperAdmin && [
            ...(isSuperAdmin ? [
              { path: '/directory', label: 'Switch to Directory', icon: MapPin },
              { path: '/app/admin?tab=directory', label: 'Directory Admin', icon: Shield }
            ] : []),
            ...(canAccessAdmin ? [{ path: '/app/guest-bookings', label: 'Session Bookings', icon: CalendarCheck, bookingApprovals: true }] : []),
            ...(canAccessAdmin ? [{ path: '/app/trials', label: 'Club Trials', icon: ClipboardList }] : []),
            { path: '/app/my-profile', label: 'My Profile', icon: UserCircle },
            ...(canAccessAdmin ? [{ path: '/app/admin', label: 'Admin Panel', icon: Shield, admin: true }] : [])
          ].map(item => {
            const directoryAdmin = item.path === '/app/admin?tab=directory';
            const adminPanel = item.path === '/app/admin';
            const currentAdminTab = new URLSearchParams(location.search).get('tab');
            const isActive = directoryAdmin
              ? location.pathname === '/app/admin' && currentAdminTab === 'directory'
              : adminPanel
                ? location.pathname === '/app/admin' && currentAdminTab !== 'directory'
                : location.pathname.startsWith(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={(event) => {
                  if (directoryAdmin) {
                    event.preventDefault();
                    navigate('/app/admin?tab=directory');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                  if (window.innerWidth < 1024) onToggle();
                }}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200",
                  isActive
                    ? item.admin ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary glow-green-sm"
                    : item.admin ? "text-muted-foreground hover:text-destructive hover:bg-destructive/5" : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                )}
              >
                <item.icon className="w-4 h-4" />
                {item.label}
                {item.membershipActions && (membershipAttentionCount > 0 || membershipAttentionError) && <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-destructive text-destructive-foreground text-[10px] font-black flex items-center justify-center" aria-label={membershipAttentionError?"Membership notification count unavailable":`${membershipAttentionCount} membership actions awaiting attention`}>{membershipAttentionError?"!":membershipAttentionCount>99?"99+":membershipAttentionCount}</span>}
                {item.eventActions && pendingEventActionCount > 0 && <span className="ml-auto rounded-full bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground">{pendingEventActionCount}</span>}
                {item.bookingApprovals && pendingBookingApprovalCount > 0 && (
                  <span
                    className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-destructive text-destructive-foreground text-[10px] font-black flex items-center justify-center"
                    aria-label={`${pendingBookingApprovalCount} session booking request${pendingBookingApprovalCount === 1 ? '' : 's'} awaiting approval`}
                    title={`${pendingBookingApprovalCount} session booking request${pendingBookingApprovalCount === 1 ? '' : 's'} awaiting approval`}
                  >
                    {pendingBookingApprovalCount > 99 ? '99+' : pendingBookingApprovalCount}
                  </span>
                )}
                {directoryAdmin && pendingDirectoryAdminCount > 0 && (
                  <span
                    className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-amber-400 text-black text-[11px] font-black flex items-center justify-center"
                    aria-label={`${pendingDirectoryAdminCount} pending directory actions`}
                    title={`${pendingDirectoryAdminCount} pending directory actions`}
                  >
                    {pendingDirectoryAdminCount}
                  </span>
                )}
                {item.admin && pendingApprovalCount > 0 && (
                  <span
                    className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-amber-400 text-black text-[11px] font-black flex items-center justify-center"
                    aria-label={`${pendingApprovalCount} pending club access approvals`}
                    title={`${pendingApprovalCount} pending club access approvals`}
                  >
                    {pendingApprovalCount}
                  </span>
                )}
              </Link>
            );
          })}
        </div>

        <div className="shrink-0 p-3 sm:p-4 border-t border-sidebar-border bg-sidebar">
          <div className="glass rounded-lg p-3">
            <p className="text-xs text-muted-foreground truncate">{user?.full_name || user?.email || 'RallyHub'}</p>
            <p className="text-xs text-primary font-medium mt-0.5">{role === 'super_admin' ? 'Super Admin' : role === 'admin' ? 'Admin' : role === 'host' ? 'Host' : 'Player'}</p>
          </div>
        </div>
      </aside>
    </>
  );
}