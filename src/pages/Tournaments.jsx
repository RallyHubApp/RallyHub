import TournivalRegistrationSummary from '@/components/tournival/TournivalRegistrationSummary';
import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trophy, Calendar, MapPin, Users, Search, Trash2, Crown, FileSpreadsheet, Zap, Flag, ArrowRight, FlaskConical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { motion } from 'framer-motion';
import { format } from 'date-fns';
import PageHeader from '@/components/shared/PageHeader';
import EmptyState from '@/components/shared/EmptyState';
import CreateTournamentModal from '@/components/tournaments/CreateTournamentModal';
import SpondImportModal from '@/components/spond/SpondImportModal';
import SpondXlsxImportModal from '@/components/spond/SpondXlsxImportModal';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { INTERCLUB_INTERNAL_FORMAT, INTERCLUB_MODULE_NAME } from '@/lib/interclubBranding';

const todayIreland = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone:'Europe/Dublin', year:'numeric', month:'2-digit', day:'2-digit' }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
};

const statusColors = {
  'Draft': 'bg-secondary text-secondary-foreground',
  'Registration Open': 'bg-accent/20 text-accent',
  'In Progress': 'bg-primary/20 text-primary',
  'Completed': 'bg-muted text-muted-foreground',
  'Cancelled': 'bg-destructive/20 text-destructive'
};

export default function Tournaments() {
  const [createOpen, setCreateOpen] = useState(false);
  const [createFormat, setCreateFormat] = useState('');
  const [kotcSpondOpen, setKotcSpondOpen] = useState(false);
  const [kotcXlsxOpen, setKotcXlsxOpen] = useState(false);
  const [newKotcTournament, setNewKotcTournament] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isAdmin, setIsAdmin] = useState(false);
  const [sandboxCreating, setSandboxCreating] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const { data: currentUser = null } = useQuery({
    queryKey: ['current-user'],
    queryFn: () => base44.auth.me().catch(() => null)
  });

  useEffect(() => {
    if (searchParams.get('create') === '1') {
      setCreateFormat('');
      setCreateOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('create');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    base44.auth.me().then(u => setIsAdmin(u?.role === 'admin')).catch(() => {});
  }, []);

  const openCreateFor = (format = '') => {
    setCreateFormat(format);
    setCreateOpen(true);
  };

  const handleQuickKotc = () => openCreateFor('King of the Court');
  const handleQuickTournival = () => openCreateFor('Tournival');
  const handleQuickClubChallenge = () => openCreateFor(INTERCLUB_INTERNAL_FORMAT);
  const createKotcSandbox = async () => {
    if (sandboxCreating) return;
    try {
      setSandboxCreating(true);
      const res = await base44.functions.invoke('manageKotcTestSandbox', { action:'create' });
      if (!res.data?.success || !res.data?.tournamentId) throw new Error(res.data?.error || 'Could not create KOTC Test Sandbox');
      queryClient.invalidateQueries({ queryKey:['tournaments'] });
      navigate(`/app/tournaments/${res.data.tournamentId}`);
    } finally {
      setSandboxCreating(false);
    }
  };

  const handleDelete = async (e, id) => {
    e.preventDefault();
    e.stopPropagation();
    const target=(await base44.entities.Tournament.filter({id},'id',1))[0];
    if(target?.competition_engine==='shared_competition_v1'){window.alert('Manage this competition from its sporting workspace.');return;}
    const linkedInterclub = await base44.entities.ClubChallengeEvent.filter({ tournament_id:id }, '-updated_date', 1).catch(() => []);
    if (linkedInterclub.length) {
      window.alert('This tournament contains a RallyHub Interclub event with its own teams, registrations and event data. It cannot be hard-deleted from this list. Open the Interclub control centre and archive it instead.');
      return;
    }
    if (!window.confirm('Delete this tournament?')) return;
    await base44.entities.Tournament.delete(id);
    queryClient.invalidateQueries({ queryKey: ['tournaments'] });
  };

  const { data: legacyTournaments = [], isLoading } = useQuery({
    queryKey: ['tournaments', currentUser?.active_tenant_id, currentUser?.active_club_id],
    queryFn: () => {
      if (!currentUser?.active_tenant_id) return [];
      const filters = { tenant_id: currentUser.active_tenant_id };
      if (currentUser.active_club_id) filters.host_club_id = currentUser.active_club_id;
      return base44.entities.Tournament.filter(filters, '-updated_date', 100);
    },
    enabled: !!currentUser
  });

  const nativeQuery=useQuery({queryKey:['tournaments','shared-formats',currentUser?.id,currentUser?.active_tenant_id,currentUser?.active_club_id],enabled:!!currentUser?.active_tenant_id&&!!currentUser?.active_club_id,staleTime:30000,retry:false,queryFn:async()=>{const r=await base44.functions.invoke('sharedCompetition',{action:'native_list'});if(!r?.data?.success||!Array.isArray(r.data.tournaments))throw Error(r?.data?.error||'Shared competitions unavailable');return r.data.tournaments;}});
  const tournaments=[...legacyTournaments.filter(t=>t.competition_engine!=='shared_competition_v1'),...(nativeQuery.data||[])];
  const filtered = tournaments
    .filter(t => {
      const matchSearch = !search || t.name?.toLowerCase().includes(search.toLowerCase());
      const matchStatus = statusFilter === 'all' || t.status === statusFilter;
      return matchSearch && matchStatus;
    })
    .sort((a, b) => new Date(b.updated_date || b.created_date || 0).getTime() - new Date(a.updated_date || a.created_date || 0).getTime());

  const displayStatus = (t) => {
    if (t.format === 'King of the Court' && t.status === 'Draft' && (t.player_ids?.length || 0) > 0) return 'Setup in progress';
    return t.status;
  };

  const cardAction = (t) => {
    if (t.format !== 'King of the Court') return 'Open control centre';
    if (t.status === 'Completed') return 'Review & edit results';
    if (t.status === 'In Progress') return 'Continue session';
    if (t.status === 'Draft' && (t.player_ids?.length || 0) > 0) return 'Continue setup';
    return 'Open control centre';
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Tournament Control Centre" description={`${tournaments.length} event${tournaments.length === 1 ? '' : 's'} · create, run and review competitions`}>
        <div className="flex flex-col sm:flex-row gap-2"><a href="/app/communications?scope=tenant&source=tournaments&returnTo=%2Fapp%2Ftournaments&label=Tournaments"><Button variant="outline" className="w-full sm:w-auto">Open in Communications</Button></a><Button className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90 w-full sm:w-auto" onClick={() => openCreateFor('')}>
          <Plus className="w-4 h-4" /> Create Competition
        </Button></div>
      </PageHeader>

<TournivalRegistrationSummary user={currentUser}/>
      <div className="glass rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <p className="text-sm font-semibold text-foreground">Start a competition</p>
            <p className="text-xs text-muted-foreground mt-0.5">Choose a featured format, add the event details, then continue into its dedicated setup.</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
          {isAdmin&&<Button data-testid="kotc-create-sandbox" variant="outline" size="sm" className="justify-start sm:justify-center border-amber-400/40 text-amber-600" onClick={createKotcSandbox} disabled={sandboxCreating}>
            <FlaskConical className="w-4 h-4 mr-2" /> {sandboxCreating?'Creating sandbox…':'KOTC Test Sandbox'}
          </Button>}
          <Button variant="ghost" size="sm" className="justify-start sm:justify-center text-muted-foreground" onClick={async () => {
            const user = await base44.auth.me().catch(() => null);
            const t = await base44.entities.Tournament.create({
              name: `King of the Court — ${new Date().toLocaleDateString('en-IE', { day: 'numeric', month: 'short' })}`,
              format: 'King of the Court', partnership_type: 'Singles', status: 'Draft', start_date: todayIreland(),
              tenant_id: user?.active_tenant_id || undefined, host_club_id: user?.active_club_id || undefined,
              counts_toward_leaderboard: false,
              kotc_num_courts: 4, kotc_num_rounds: 9, kotc_score_format: 'first_11', player_ids: [], partner_pairs: [],
            });
            queryClient.invalidateQueries({ queryKey: ['tournaments'] });
            setNewKotcTournament(t);
            setKotcXlsxOpen(true);
          }}>
            <FileSpreadsheet className="w-4 h-4 mr-2" /> Import KOTC roster
          </Button>
          </div>
        </div>
        <div className="grid md:grid-cols-3 gap-3">
          {[
            { title: 'King of the Court', desc: 'Fast-moving court rotation for club sessions and social competition.', icon: Crown, action: handleQuickKotc, accent: 'text-yellow-400 bg-yellow-500/10' },
            { title: 'Tournival', desc: 'Group play followed by a seeded knockout competition.', icon: Zap, action: handleQuickTournival, accent: 'text-accent bg-accent/10' },
            { title: INTERCLUB_MODULE_NAME, desc: 'Run an interclub event with fairness, live scoring and event-day controls.', icon: Flag, action: handleQuickClubChallenge, accent: 'text-primary bg-primary/10' },
          ].map(item => (
            <button key={item.title} onClick={item.action} className="group text-left rounded-xl border border-border bg-secondary/30 p-4 hover:bg-secondary/60 hover:border-muted-foreground/40 transition-all min-h-[132px]">
              <div className="flex items-start justify-between gap-3">
                <div className={cn('w-10 h-10 rounded-lg flex items-center justify-center', item.accent)}><item.icon className="w-5 h-5" /></div>
                <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
              </div>
              <p className="text-sm font-semibold text-foreground mt-3">{item.title}</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{item.desc}</p>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search tournaments..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9 bg-secondary border-border" />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-44 bg-secondary border-border"><SelectValue placeholder="All Statuses" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="Draft">Draft</SelectItem>
            <SelectItem value="Registration Open">Registration Open</SelectItem>
            <SelectItem value="In Progress">In Progress</SelectItem>
            <SelectItem value="Completed">Completed</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {nativeQuery.isError&&<div role="alert" className="rounded border border-amber-500 p-3 text-sm">Shared competitions could not be loaded. <Button type="button" variant="outline" onClick={()=>nativeQuery.refetch()}>Retry shared competitions</Button></div>}
      {!isLoading && filtered.length === 0 ? (
        <EmptyState icon={Trophy} title="No tournaments" description="Create your first tournament to get started" actionLabel="Create Tournament" onAction={() => setCreateOpen(true)} />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((t, i) => (
            <motion.div key={t.id} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
              <div className="relative">
              {isAdmin && t.competition_engine!=='shared_competition_v1' && (
                <button
                  onClick={e => handleDelete(e, t.id)}
                  className="absolute top-3 right-3 z-10 p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <Link to={`/app/tournaments/${t.id}${t.competition_engine==='shared_competition_v1'?'?native=1':''}`} className="rounded-xl border border-border bg-card/60 p-4 sm:p-5 block hover:border-primary/30 hover:bg-card transition-all duration-200 group h-full">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="min-w-0">
                    <Badge variant="outline" className="text-[10px] mb-2">{t.format}</Badge>
                    <h3 className="text-sm sm:text-base font-semibold text-foreground group-hover:text-primary transition-colors break-words pr-6">{t.name}</h3>
                  </div>
                  <Badge className={cn("text-[10px] shrink-0", statusColors[t.status] || statusColors['Draft'])}>{displayStatus(t)}</Badge>
                </div>
                <div className="mt-3 space-y-1.5">
                  {t.start_date && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Calendar className="w-3 h-3" />
                      {format(new Date(t.start_date), 'MMM d, yyyy')}
                      {t.end_date && ` — ${format(new Date(t.end_date), 'MMM d, yyyy')}`}
                    </div>
                  )}
                  {t.location && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <MapPin className="w-3 h-3" /> {t.location}
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Users className="w-3 h-3" /> {t.competition_engine==='shared_competition_v1'?(t.player_count??0):(t.player_ids?.length||0)}{t.max_players ? `/${t.max_players}` : ''} players
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-border flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">{cardAction(t)}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                </div>
              </Link>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      <CreateTournamentModal
        open={createOpen}
        initialFormat={createFormat}
        onOpenChange={(open) => { setCreateOpen(open); if (!open) setCreateFormat(''); }}
        onCreated={(created) => {
          queryClient.invalidateQueries({ queryKey: ['tournaments'] });
          if (created?.id) navigate(`/app/tournaments/${created.id}${created.competition_engine==='shared_competition_v1'?'?native=1':''}`);
        }}
      />

      {newKotcTournament && (
        <SpondXlsxImportModal
          open={kotcXlsxOpen}
          onOpenChange={(open) => { setKotcXlsxOpen(open); if (!open) navigate(`/app/tournaments/${newKotcTournament.id}`); }}
          tournament={newKotcTournament}
          onImported={() => { setKotcXlsxOpen(false); navigate(`/app/tournaments/${newKotcTournament.id}`); }}
        />
      )}

      {newKotcTournament && (
        <SpondImportModal
          open={kotcSpondOpen}
          onOpenChange={(open) => {
            setKotcSpondOpen(open);
            if (!open) navigate(`/app/tournaments/${newKotcTournament.id}`);
          }}
          tournament={newKotcTournament}
          onImported={() => {
            setKotcSpondOpen(false);
            navigate(`/app/tournaments/${newKotcTournament.id}`);
          }}
        />
      )}
    </div>
  );
}