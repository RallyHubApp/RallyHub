import DirectoryCategoryOther from './pages/DirectoryCategoryOther';
import DirectoryCategoryHolidays from './pages/DirectoryCategoryHolidays';
import DirectoryCategoryEquipment from './pages/DirectoryCategoryEquipment';
import DirectoryCategoryCoaching from './pages/DirectoryCategoryCoaching';
import DirectoryCategoryEvents from './pages/DirectoryCategoryEvents';
import DirectoryCategoryClubs from './pages/DirectoryCategoryClubs';
import { lazy, Suspense } from 'react';
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes, Navigate, useLocation } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { AppearanceProvider } from '@/lib/AppearanceContext';
import { HostAppearanceControl } from '@/components/appearance/AppearanceControls';
import { base44 } from '@/api/base44Client';
import ProtectedRoute from '@/components/ProtectedRoute';
import SiteAnalytics from '@/components/public/SiteAnalytics';

const AppLayout = lazy(() => import('@/components/layout/AppLayout'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const ClubCommandCentre = lazy(() => import('@/pages/ClubCommandCentre'));
const Players = lazy(() => import('@/pages/Players'));
const PlayerProfile = lazy(() => import('@/pages/PlayerProfile'));
const Tournaments = lazy(() => import('@/pages/Tournaments'));
const TenantEvents = lazy(() => import('@/pages/TenantEvents'));
const TournamentDetail = lazy(() => import('@/pages/TournamentDetail'));
const MatchCenter = lazy(() => import('@/pages/MatchCenter'));
const Leaderboard = lazy(() => import('@/pages/Leaderboard'));
const Analytics = lazy(() => import('@/pages/Analytics'));
const MyProfile = lazy(() => import('@/pages/MyProfile'));
const AdminPanel = lazy(() => import('@/pages/AdminPanel'));
const AdminMediaReview = lazy(() => import('@/pages/AdminMediaReview'));
const PublicRegister = lazy(() => import('@/pages/PublicRegister'));
const PublicTournament = lazy(() => import('@/pages/PublicTournament'));
import Landing from '@/pages/Landing';
const About = lazy(() => import('@/pages/About'));
const Contact = lazy(() => import('@/pages/Contact'));
const DirectoryLegalDocument = lazy(() => import('@/pages/DirectoryLegalDocument'));
const Events = lazy(() => import('@/pages/Events'));
const PrivateEventBooking = lazy(() => import('./pages/PrivateEventBooking'));
const PublicEventDetail = lazy(() => import('@/pages/PublicEventDetail'));
const MyEvents = lazy(() => import('@/pages/MyEvents'));
import PendingApprovalScreen from '@/components/PendingApprovalScreen';
import AndroidInstallPrompt from '@/components/AndroidInstallPrompt';
const Login = lazy(() => import('@/pages/Login'));
const Register = lazy(() => import('@/pages/Register'));
const ForgotPassword = lazy(() => import('@/pages/ForgotPassword'));
const ResetPassword = lazy(() => import('@/pages/ResetPassword'));
const Mfa = lazy(() => import('@/pages/Mfa'));
const PublicClubChallengeDisplay = lazy(() => import('@/pages/PublicClubChallengeDisplay'));
const PublicInterclubParticipantResult = lazy(() => import('@/pages/PublicInterclubParticipantResult'));
const PublicClubChallengeVote = lazy(() => import('@/pages/PublicClubChallengeVote'));
const PublicClubChallengeShowcaseScorer = lazy(() => import('@/pages/PublicClubChallengeShowcaseScorer'));
const PublicInterclubRegistration = lazy(() => import('@/pages/PublicInterclubRegistration'));
const KotcAnnouncementPriorityPreview = lazy(() => import('@/pages/KotcAnnouncementPriorityPreview'));
const TournivalRehearsalPreview = lazy(() => import('@/pages/TournivalRehearsalPreview'));
const PublicTournivalRegistration = lazy(() => import('@/pages/PublicTournivalRegistration'));
const PublicTournivalPlayer = lazy(() => import('@/pages/PublicTournivalPlayer'));
const PublicTournivalHall = lazy(() => import('@/pages/PublicTournivalHall'));
const PublicTournivalHost = lazy(() => import('@/pages/PublicTournivalHost'));
const SocialTournivalTrial = lazy(() => import('@/pages/SocialTournivalTrial'));
const SocialTournivalWelcome = lazy(() => import('@/pages/SocialTournivalTrial').then(module => ({ default: module.SocialTournivalWelcome })));
const SocialTournivalCourtScore = lazy(() => import('@/pages/SocialTournivalCourtScore'));
const PublicInterclubTeamManager = lazy(() => import('@/pages/PublicInterclubTeamManager'));
const PublicInterclubCommittee = lazy(() => import('@/pages/PublicInterclubCommittee'));
const PublicGuestSessionBooking = lazy(() => import('@/pages/PublicGuestSessionBooking'));
const GuestBookingChange = lazy(() => import('@/pages/GuestBookingChange'));
const PublicGuestRequest = lazy(() => import('@/pages/PublicGuestRequest'));
const KotcHostSession = lazy(() => import('@/pages/KotcHostSession'));
const KotcEventHost = lazy(() => import('@/pages/KotcEventHost'));
const PublicKotcResults = lazy(() => import('@/pages/PublicKotcResults'));
const PublicKotcScorer = lazy(() => import('@/pages/PublicKotcScorer'));
const PublicKotcParticipantResult = lazy(() => import('@/pages/PublicKotcParticipantResult'));
const PublicPlayerLinkGuide = lazy(() => import('@/pages/PublicPlayerLinkGuide'));
const PublicDirectory = lazy(() => import('@/pages/PublicDirectory'));
const PublicClubProfile = lazy(() => import('@/pages/PublicClubProfile'));
const PublicVenueProfile = lazy(() => import('@/pages/PublicVenueProfile'));
const DirectoryClaim = lazy(() => import('@/pages/DirectoryClaim'));
const AddDirectoryClub = lazy(() => import('@/pages/AddDirectoryClub'));
const CountyDirectory = lazy(() => import('@/pages/CountyDirectory'));
const DirectoryListingEdit = lazy(() => import('@/pages/DirectoryListingEdit'));
const DirectoryEvents = lazy(() => import('@/pages/DirectoryEvents'));
const EventQuickStart = lazy(() => import('@/pages/EventQuickStart'));
const DirectoryHelp = lazy(() => import('@/pages/DirectoryHelp'));
const DirectoryStory = lazy(() => import('@/pages/DirectoryStory'));
const DirectoryQuickStart = lazy(() => import('@/pages/DirectoryQuickStart'));
const DirectoryPlayerUpdates = lazy(() => import('@/pages/DirectoryPlayerUpdates'));
const TestClubEntry = lazy(() => import('@/pages/TestClubEntry'));
const GuestBookings = lazy(() => import('@/pages/GuestBookings'));
const MembershipConsole = lazy(() => import('@/pages/MembershipConsole'));
const PublicMembershipApplication = lazy(() => import('@/pages/PublicMembershipApplication'));
const PublicWaitingList = lazy(() => import('@/pages/PublicWaitingList'));
const PublicClubPolicies = lazy(() => import('@/pages/PublicClubPolicies'));
const WaitingList = lazy(() => import('@/pages/WaitingList'));
const MemberPlay = lazy(() => import('@/pages/MemberPlay'));
const MemberVenues = lazy(() => import('@/pages/MemberVenues'));
const MemberLearn = lazy(() => import('@/pages/MemberLearn'));
const ManageLearn = lazy(() => import('@/pages/ManageLearn'));
const FinanceSummary = lazy(() => import('@/pages/FinanceSummary'));
const MemberShop = lazy(() => import('@/pages/MemberShop'));
const MemberMessages = lazy(() => import('@/pages/MemberMessages'));
const MemberForecast = lazy(() => import('@/pages/MemberForecast'));
const TrialApply = lazy(() => import('@/pages/TrialApply'));
const TrialActivate = lazy(() => import('@/pages/TrialActivate'));
const TrialPortal = lazy(() => import('@/pages/TrialPortal'));
const TrialAdmin = lazy(() => import('@/pages/TrialAdmin'));
const ProtectedContactActionPreview = lazy(() => import('@/pages/ProtectedContactActionPreview'));
const CommunicationsCentre = lazy(() => import('@/pages/CommunicationsCentre'));

const LoadingScreen = () => (
  <div className="fixed inset-0 flex items-center justify-center bg-background">
    <div className="flex flex-col items-center gap-3">
      <div className="w-10 h-10 rounded-lg bg-primary/20 flex items-center justify-center">
        <span className="text-primary font-bold text-sm">RH</span>
      </div>
      <div className="w-8 h-8 border-4 border-secondary border-t-primary rounded-full animate-spin"></div>
    </div>
  </div>
);

const AppAccessGate = () => {
  const { isLoadingPublicSettings, user } = useAuth();
  const isNonAdmin = !!user?.id && user?.role !== 'admin';
  const { data: hostGrants = [], isLoading: isLoadingHostGrants } = useQuery({
    queryKey: ['my-kotc-session-access', user?.id],
    queryFn: () => base44.entities.KotcSessionAccess.filter({ user_id: user.id, status: 'active' }),
    enabled: isNonAdmin,
    staleTime: 15000,
  });
  const { data: clubAccesses = [], isLoading: isLoadingClubAccess } = useQuery({
    queryKey: ['my-rallyhub-club-access', user?.id],
    queryFn: () => base44.entities.ClubUserAccess.filter({ user_id: user.id, status: 'active' }),
    enabled: isNonAdmin,
    staleTime: 15000,
  });
  const { data: directoryAccesses = [], isLoading: isLoadingDirectoryAccess } = useQuery({
    queryKey: ['my-directory-listing-access', user?.id],
    queryFn: () => base44.entities.DirectoryListingAccess.filter({ user_id: user.id, status: 'active' }),
    enabled: isNonAdmin,
    staleTime: 15000,
  });
  const { data: trialState = null, isLoading: isLoadingTrialState } = useQuery({
    queryKey: ['my-rallyhub-trial-state', user?.id],
    queryFn: async () => {
      const res = await base44.functions.invoke('trialJourney', { action: 'my_state' });
      if (res.data?.error) throw new Error(res.data.error);
      return res.data || null;
    },
    enabled: isNonAdmin,
    staleTime: 15000,
  });
  if (
    isLoadingPublicSettings ||
    (isNonAdmin && (isLoadingHostGrants || isLoadingClubAccess || isLoadingDirectoryAccess || isLoadingTrialState))
  ) {
    return <LoadingScreen />;
  }

  // A temporary Session Host grant intentionally puts the account into a restricted
  // event-only experience for the duration of that grant. Direct attempts to browse
  // /app pages are redirected back to the authorised KOTC session.
  if (user?.role !== 'admin') {
    const now = Date.now();
    const activeHost = (hostGrants || []).find(grant =>
      ['session_host', 'assistant_host'].includes(grant.role) &&
      (!grant.starts_at || Date.parse(grant.starts_at) <= now) &&
      (!grant.ends_at || Date.parse(grant.ends_at) >= now)
    );
    if (activeHost?.session_id && (clubAccesses || []).length === 0) return <Navigate to={`/kotc-host/${activeHost.session_id}`} replace />;
  }

  if (user?.role === 'admin') return <AuthenticatedRoutes />;

  // Entitlement-controlled trial tenants get a deliberately narrow RallyHub shell.
  // This is evaluated before the normal Club app so an expired trial gets a clear
  // read-only expiry screen instead of falling through to a generic approval page.
  if (trialState?.hasTrial) return <TrialRoutes initialState={trialState} />;

  const now = Date.now();
  const activeClubAccess = (clubAccesses || []).find(access =>
    access.status === 'active' &&
    (!access.starts_at || Date.parse(access.starts_at) <= now) &&
    (!access.ends_at || Date.parse(access.ends_at) >= now)
  );

  // Directory ownership/editing is deliberately NOT RallyHub Club access.
  // A non-admin must have an explicit active ClubUserAccess grant before any /app
  // dashboard, player, tournament, match, leaderboard or analytics route can load.
  if (activeClubAccess && user?.approval_status === 'approved') {
    return <AuthenticatedRoutes />;
  }

  if ((directoryAccesses || []).length > 0) {
    return <Navigate to="/directory?manage=1" replace />;
  }

  return <PendingApprovalScreen status={user?.approval_status || 'pending'} />;
};


const TrialRoutes = ({ initialState }) => {
  const expired = !!initialState?.journey?.expired || initialState?.journey?.status === 'expired';
  const liveEventGraceActive = initialState?.journey?.liveEventGraceActive === true;
  return (
    <Routes>
      <Route index element={<TrialPortal initialState={initialState} />} />
      {(!expired || liveEventGraceActive) && <Route path="tournaments/:id" element={<TournamentDetail />} />}
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  );
};

const AuthenticatedRoutes = () => (
  <Routes>
    <Route element={<AppLayout />}>
      <Route index element={<Dashboard />} />
      <Route path="club-command-centre" element={<ClubCommandCentre />} />
      <Route path="players" element={<Players />} />
      <Route path="players/:id" element={<PlayerProfile />} />
      <Route path="events" element={<TenantEvents />} />
      <Route path="tournaments" element={<Tournaments />} />
      <Route path="tournaments/:id" element={<TournamentDetail />} />
      <Route path="matches" element={<MatchCenter />} />
      <Route path="leaderboard" element={<Leaderboard />} />
      <Route path="analytics" element={<Analytics />} />
      <Route path="play" element={<MemberPlay />} />
      <Route path="venues" element={<MemberVenues />} />
      <Route path="clubhouse" element={<MemberVenues />} />
      <Route path="learn" element={<MemberLearn />} />
      <Route path="learn/manage" element={<ManageLearn />} />
      <Route path="shop" element={<MemberShop />} />
      <Route path="messages" element={<MemberMessages />} />
      <Route path="forecast" element={<MemberForecast />} />
      <Route path="my-profile" element={<MyProfile />} />
      <Route path="admin" element={<AdminPanel />} />
      <Route path="admin/media-review" element={<AdminMediaReview />} />
      <Route path="admin/contact-action-preview" element={<ProtectedContactActionPreview />} />
      <Route path="guest-bookings" element={<GuestBookings />} />
      <Route path="membership" element={<MembershipConsole />} />
      <Route path="finance" element={<FinanceSummary />} />
      <Route path="waiting-list" element={<WaitingList />} />
      <Route path="trials" element={<TrialAdmin />} />
      <Route path="communications" element={<CommunicationsCentre />} />
    </Route>
    <Route path="*" element={<Navigate to="/app" replace />} />
  </Routes>
);

function RouteAwareAppearanceControl() {
  const location = useLocation();
  const isDedicatedHostRoute = location.pathname.startsWith('/kotc-host/');
  return isDedicatedHostRoute ? <HostAppearanceControl /> : null;
}

function RouteAwareSiteAnalytics() {
  const { pathname } = useLocation();
  return pathname.startsWith('/social-tournival') ? null : <SiteAnalytics />;
}

function RouteAwareCopyrightFooter() {
  const location = useLocation();
  const isAppRoute = location.pathname === '/app' || location.pathname.startsWith('/app/');
  if (!isAppRoute) return null;

  return (
    <footer className="bg-[#053c56] text-white" aria-label="RallyHub copyright">
      <div className="lg:pl-64">
        <div className="mx-auto flex min-h-[42px] max-w-[1380px] items-center justify-center px-4 py-2 text-center text-[11px] font-medium text-white/80 sm:px-6 lg:px-10 xl:px-12">
          © 2026 RallyHub All rights reserved.
        </div>
      </div>
    </footer>
  );
}

function App() {
  // Private branch-only, deliberately no account, game, analytics or backend calls.
  if(window.location.pathname==='/kotc-audio-rehearsal')return <Suspense fallback={<LoadingScreen />}><KotcAnnouncementPriorityPreview/></Suspense>;
  return (
    <AppearanceProvider>
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <Suspense fallback={<LoadingScreen />}>
          <Routes>
            {/* Auth routes */}
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/mfa" element={<Mfa />} />
            <Route path="/trial/apply" element={<TrialApply />} />

            {/* Public landing — no auth check, always accessible */}
            <Route path="/" element={<Landing />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/legal/:type" element={<DirectoryLegalDocument />} />
            <Route path="/events" element={<Events />} />
            <Route path="/events/quick-start" element={<EventQuickStart />} />
            <Route path="/events/my" element={<MyEvents />} />
            <Route path="/events/:slug" element={<PublicEventDetail />} />
            <Route path="/private-event/:eventId/:token" element={<PrivateEventBooking />} />
            <Route path="/directory" element={<PublicDirectory />} />
            <Route path="/directory/category/clubs" element={<DirectoryCategoryClubs />} />
            <Route path="/directory/category/events" element={<DirectoryCategoryEvents />} />
            <Route path="/directory/category/coaching" element={<DirectoryCategoryCoaching />} />
            <Route path="/directory/category/equipment" element={<DirectoryCategoryEquipment />} />
            <Route path="/directory/category/holidays" element={<DirectoryCategoryHolidays />} />
            <Route path="/directory/category/other" element={<DirectoryCategoryOther />} />
            <Route path="/directory/:slug" element={<PublicClubProfile />} />
            <Route path="/pickleball-venues/:clubSlug/:venueId" element={<PublicVenueProfile />} />
            <Route path="/directory/:slug/policies" element={<PublicClubPolicies />} />
            <Route path="/directory/add" element={<AddDirectoryClub />} />
            <Route path="/pickleball-clubs/:countySlug" element={<CountyDirectory />} />
            <Route path="/directory/:slug/claim" element={<DirectoryClaim />} />
            <Route path="/directory/:slug/edit" element={<DirectoryListingEdit />} />
            <Route path="/directory/:slug/events" element={<DirectoryEvents />} />
            <Route path="/directory/help" element={<DirectoryHelp />} />
            <Route path="/directory/story" element={<DirectoryStory />} />
            <Route path="/directory/quick-start" element={<DirectoryQuickStart />} />
            <Route path="/directory/player-updates" element={<DirectoryPlayerUpdates />} />

            {/* Public utility routes — no auth required */}
            <Route path="/register/:id" element={<PublicRegister />} />
            <Route path="/tournament/:id" element={<PublicTournament />} />
            <Route path="/tournament/:slug/:id" element={<PublicTournament />} />
            <Route path="/:slug/:id" element={<PublicTournament />} />
            <Route path="/t/:id" element={<PublicTournament />} />
            <Route path="/club-challenge/register/:token" element={<PublicInterclubRegistration />} />
            <Route path="/tournival/rehearsal/:id/:view/:playerId?" element={<TournivalRehearsalPreview />} />
            <Route path="/tournival/register/:token" element={<PublicTournivalRegistration />} />
            <Route path="/tournival/player/:token" element={<PublicTournivalPlayer />} />
            <Route path="/tournival/live/:id" element={<PublicTournivalHall />} />
            <Route path="/tournival/host/:token" element={<PublicTournivalHost />} />
            <Route path="/social-tournival/score/:event" element={<SocialTournivalCourtScore />} />
            <Route path="/social-tournival/court-help/:event" element={<SocialTournivalCourtScore manage />} />
            <Route path="/social-tournival/player/:event" element={<SocialTournivalTrial view="player" />} />
            <Route path="/club-challenge/team-manager/:token" element={<PublicInterclubTeamManager />} />
            <Route path="/club-challenge/committee/:token" element={<PublicInterclubCommittee />} />
            <Route path="/guest-session/:token" element={<PublicGuestSessionBooking />} />
            <Route path="/guest/:clubSlug" element={<PublicGuestRequest />} />
            <Route path="/membership" element={<Navigate to="/membership/clare-pickleball" replace />} />
            <Route path="/membership/:clubSlug" element={<PublicMembershipApplication />} />
            <Route path="/waiting-list/:clubSlug" element={<PublicWaitingList />} />
            <Route path="/book/:token" element={<PublicGuestSessionBooking />} />
            <Route path="/booking-change/:token" element={<GuestBookingChange />} />
            <Route path="/club-challenge/display/:token" element={<PublicClubChallengeDisplay />} />
            <Route path="/interclub-results/:token" element={<PublicInterclubParticipantResult />} />
            <Route path="/club-challenge/vote/:token" element={<PublicClubChallengeVote />} />
            <Route path="/club-challenge/showcase-score/:token" element={<PublicClubChallengeShowcaseScorer />} />
            <Route path="/kotc-results/:token" element={<PublicKotcResults />} />
            <Route path="/kotc-live/:token" element={<PublicKotcResults />} />
            <Route path="/kotc-score/:token" element={<PublicKotcScorer />} />
            <Route path="/kotc-player/:token" element={<PublicKotcParticipantResult />} />
            <Route path="/guides/clare-pickleball/player-link" element={<PublicPlayerLinkGuide />} />

            {/* Protected app routes */}
            <Route element={<ProtectedRoute fallback={<LoadingScreen />} unauthenticatedElement={<SocialTournivalWelcome />} />}>
              <Route path="/social-tournival" element={<SocialTournivalTrial />} />
            </Route>
            <Route element={<ProtectedRoute fallback={<LoadingScreen />} />}>
              <Route path="/social-tournival/host/:event" element={<SocialTournivalTrial view="host" />} />
              <Route path="/trial/activate" element={<TrialActivate />} />
              <Route path="/kotc-host/:sessionId" element={<KotcHostSession />} />
              <Route path="/kotc-event-host/:tournamentId" element={<KotcEventHost />} />
              <Route path="/test-club-entry" element={<TestClubEntry />} />
              <Route path="/app/*" element={<AppAccessGate />} />
              <Route path="/players" element={<Navigate to="/app/players" replace />} />
              <Route path="/players/:id" element={<LegacyRedirect prefix="/app/players/" paramKey="id" />} />
              <Route path="/tournaments" element={<Navigate to="/app/tournaments" replace />} />
              <Route path="/tournaments/:id" element={<LegacyRedirect prefix="/app/tournaments/" paramKey="id" />} />
              <Route path="/matches" element={<Navigate to="/app/matches" replace />} />
              <Route path="/leaderboard" element={<Navigate to="/app/leaderboard" replace />} />
              <Route path="/analytics" element={<Navigate to="/app/analytics" replace />} />
              <Route path="/my-profile" element={<Navigate to="/app/my-profile" replace />} />
              <Route path="/admin" element={<Navigate to="/app/admin" replace />} />
              <Route path="/dashboard" element={<Navigate to="/app" replace />} />
            </Route>

            <Route path="*" element={<PageNotFound />} />
          </Routes>
          <RouteAwareSiteAnalytics />
          <RouteAwareCopyrightFooter />
          </Suspense>
          <RouteAwareAppearanceControl />
        </Router>
        <Toaster />
        <AndroidInstallPrompt />
      </QueryClientProvider>
    </AuthProvider>
    </AppearanceProvider>
  )
}

// Helper to redirect parameterised legacy routes like /players/:id → /app/players/:id
function LegacyRedirect({ prefix, paramKey }) {
  const params = new URLSearchParams(window.location.search);
  // Extract param from pathname
  const parts = window.location.pathname.split('/');
  const id = parts[parts.length - 1];
  return <Navigate to={`${prefix}${id}`} replace />;
}

export default App