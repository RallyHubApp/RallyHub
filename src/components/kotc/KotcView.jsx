import { normaliseKotcName } from './kotcNameSearch';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Users, Download, UserPlus, FileSpreadsheet, ChevronDown, ChevronUp } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import GlassCard from '@/components/shared/GlassCard';
import KotcV2SessionView from './KotcV2SessionView';
import SpondImportModal from '@/components/spond/SpondImportModal';
import SpondXlsxImportModal from '@/components/spond/SpondXlsxImportModal';
import PlayerRegisterModal from '@/components/registration/PlayerRegisterModal';
import useKotcRole from '@/hooks/useKotcRole';
import KotcPlayerManagement from './KotcPlayerManagement';
import KotcEventHostAccess from './KotcEventHostAccess';
import KotcDelegatedSpond from './KotcDelegatedSpond';
import KotcNativeSessionImport from './KotcNativeSessionImport';
import {useAuth} from '@/lib/AuthContext';

export default function KotcView({ tournament, players, allPlayers, queryClient, delegatedHost=false }) {
  const {user}=useAuth();
  const isSandbox = String(tournament?.description || '').includes('RALLYHUB_KOTC_SANDBOX_V1');
  const [addPlayersOpen, setAddPlayersOpen] = useState(false);
  const [selectedPlayerIds, setSelectedPlayerIds] = useState([]);
  const [playerSearch, setPlayerSearch] = useState('');
  const [spondOpen, setSpondOpen] = useState(false);
  const [xlsxOpen, setXlsxOpen] = useState(false);
  const [selfRegisterOpen, setSelfRegisterOpen] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(true);
  const { canManagePlayers: roleCanManage, isTrialHost } = useKotcRole();
  const canManagePlayers=delegatedHost||roleCanManage;
  const { data: kotcState } = useQuery({
    queryKey: ['kotc-shell-state', tournament.id],
    queryFn: async () => (await base44.functions.invoke('getKotcV2State', { tournamentId: tournament.id })).data,
    // The child live-session view owns polling once a session exists. Re-polling the
    // shell every 15s can remount the roster/setup path on mobile during a live start.
    refetchInterval: (query) => query.state.data?.session ? false : 15000,
  });
  const hasSession = !!kotcState?.session && !['cancelled','abandoned'].includes(String(kotcState.session.status||'').toLowerCase());

  const isStarted = hasSession || tournament.status === 'Completed';
  const usesNativeRoster=Boolean(tournament.kotc_native_import);
  const guestPlayers = (tournament.kotc_guest_roster || []).map(g => ({ id: g.guest_id, full_name: g.display_name, is_guest: true, relationship_type: 'guest' }));
  const sessionPlayers = [...players, ...guestPlayers];
  const operationalPlayers = React.useMemo(() => [...(allPlayers || [])]
    .filter(p => String(p.status || 'Active').toLowerCase() === 'active')
    .filter(p => !['archived','inactive'].includes(String(p.relationship_status || '').toLowerCase()))
    .sort((a,b) => String(a.full_name || '').localeCompare(String(b.full_name || ''), 'en', { sensitivity:'base' })), [allPlayers]);
  const availablePlayers = operationalPlayers.filter(p => !tournament.player_ids?.includes(p.id));
  const searchedAvailablePlayers = playerSearch.trim()
    ? availablePlayers.filter(p => normaliseKotcName(p.full_name).includes(normaliseKotcName(playerSearch)))
    : availablePlayers;

  const updateTournamentRoster = async (patch) => {
    if(tournament.kotc_native_import){
      const res=await base44.functions.invoke('memberSessionBookings',{action:'native_kotc_manual_roster',tournamentId:tournament.id,
        expectedRosterIds:[...(tournament.player_ids||[]),...(tournament.kotc_guest_roster||[]).map(g=>g.guest_id)],
        expectedOrder:tournament.kotc_player_order||[],patch});
      if(!res.data?.success)throw Error(res.data?.error||'Roster change not confirmed. Refresh.');
      return res.data;
    }

    if (delegatedHost) {
      const res=await base44.functions.invoke('manageKotcEventHost',{action:'roster',tournamentId:tournament.id,player_ids:patch.player_ids??tournament.player_ids??[],kotc_guest_roster:patch.kotc_guest_roster});
      if(res.data?.error)throw Error(res.data.error);return res.data;
    }
    if (isTrialHost) {
      const res = await base44.functions.invoke('trialJourney', {
        action: 'update_kotc_tournament',
        tournamentId: tournament.id,
        ...(patch.player_ids !== undefined ? { playerIds: patch.player_ids } : {}),
        ...(patch.kotc_guest_roster !== undefined ? { guestRoster: patch.kotc_guest_roster } : {}),
        ...(patch.kotc_player_order !== undefined ? { playerOrder: patch.kotc_player_order } : {}),
      });
      if (res.data?.error) throw new Error(res.data.error);
      return res.data?.tournament;
    }
    return base44.entities.Tournament.update(tournament.id, patch);
  };

  const addPlayers = async () => {
    const newIds = [...(tournament.player_ids || []), ...selectedPlayerIds];
    await updateTournamentRoster({ player_ids: newIds });
    toast.success(`${selectedPlayerIds.length} players added`);
    setSelectedPlayerIds([]);
    setPlayerSearch('');
    setAddPlayersOpen(false);
    queryClient.invalidateQueries({ queryKey: ['tournament', tournament.id] });
    if(delegatedHost)queryClient.invalidateQueries({queryKey:['kotc-event-host',tournament.id]});
    queryClient.invalidateQueries({ queryKey: ['players'] });
  };

  return (
    <div id="kotc-start-section" className="space-y-4">
      {!isSandbox && !delegatedHost && user?.role==='admin' && <KotcEventHostAccess tournamentId={tournament.id}/>}
      {isSandbox && <div data-testid="kotc-sandbox-banner" className="rounded-xl border-2 border-amber-400/50 bg-amber-500/10 p-3 sm:p-4">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-amber-600">TEST SANDBOX — isolated</p>
        <p className="text-sm font-semibold mt-1">18 dummy guests only · excluded from member stats, KOTC history and club leaderboards</p>
        <p className="text-[11px] text-muted-foreground mt-1">Spond, member imports and player email are disabled here. Public, scorer and delegated-host links remain available for testing.</p>
      </div>}
      <GlassCard>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-[0.2em] text-primary font-semibold">King of the Court V2</p>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground mt-1">{tournament.name}</h1>
            <p className="text-xs text-muted-foreground mt-1">
              {tournament.start_date ? new Date(`${String(tournament.start_date).slice(0,10)}T12:00:00`).toLocaleDateString('en-IE', { weekday:'short', day:'numeric', month:'short' }) : 'Session'}
              {tournament.location ? ` · ${tournament.location}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {!hasSession && canManagePlayers && !isSandbox && <Button data-testid="kotc-setup-roster" variant="outline" size="sm" onClick={() => setRosterOpen(v => !v)}>
              <Users className="w-3.5 h-3.5 mr-1" /> Roster
            </Button>}
            {hasSession && <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[10px] font-semibold text-primary">CURRENT SESSION</span>}
          </div>
        </div>
      </GlassCard>

      {delegatedHost && !isStarted && !usesNativeRoster && <KotcDelegatedSpond tournament={tournament} onImported={()=>{queryClient.invalidateQueries({queryKey:['kotc-event-host',tournament.id]});queryClient.invalidateQueries({queryKey:['tournament',tournament.id]});}}/>}
      {/* Pre-session roster: keep the normal path short. Spond refresh is the primary action;
          manual/XLSX tools and the player list are available only when explicitly opened. */}
      {!isStarted && (
        <GlassCard>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Session Roster · {sessionPlayers.length} players</h3>
              <p className="text-xs text-muted-foreground mt-1">{usesNativeRoster?'Refresh from the linked RallyHub session. Check attendance or make host roster changes before creating Round 1.':'Check attendance and make your roster changes here before creating Round 1. Spond is an import, not a lock: remove no-shows, add or replace players, then review the draw.'}</p>
            </div>
            <div className="flex gap-2 flex-wrap">
              {!isSandbox&&canManagePlayers&&tournament.nativeSessionImportEnabled===true&&<KotcNativeSessionImport tournament={tournament} onImported={()=>{
                queryClient.invalidateQueries({queryKey:['tournament',tournament.id]});
                queryClient.invalidateQueries({queryKey:['kotc-event-host',tournament.id]});
                queryClient.invalidateQueries({queryKey:['players']});
              }}/>}
              {isSandbox ? <span className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-600">Dummy roster locked</span> : canManagePlayers && !delegatedHost ? (usesNativeRoster?null:<Button size="sm" onClick={() => setSpondOpen(true)}>
                <Download className="w-3 h-3 mr-1" /> Refresh from Spond
              </Button>) : usesNativeRoster?<span className="text-xs text-muted-foreground">Respond in your club session</span>:<Button size="sm" className="bg-primary text-primary-foreground gap-1" onClick={() => setSelfRegisterOpen(true)}>
                <UserPlus className="w-3 h-3" /> Register to Play
              </Button>}
              {canManagePlayers && !isSandbox && <Button variant="outline" size="sm" onClick={() => setRosterOpen(v => !v)}>
                {rosterOpen ? <ChevronUp className="w-3 h-3 mr-1" /> : <ChevronDown className="w-3 h-3 mr-1" />}
                Roster
              </Button>}
            </div>
          </div>

          {rosterOpen && canManagePlayers && !isSandbox && <div className="mt-4 pt-4 border-t border-border space-y-3" data-testid="kotc-visible-roster-tools">
            <div className="flex gap-2 flex-wrap">
              <Button variant="default" className="min-h-11" onClick={() => setAddPlayersOpen(true)} data-testid="kotc-add-player-visible"><UserPlus className="w-4 h-4 mr-1" />Add Player</Button>
              {!isTrialHost && !delegatedHost && !usesNativeRoster && <Button variant="outline" className="min-h-11" onClick={() => setXlsxOpen(true)}><FileSpreadsheet className="w-4 h-4 mr-1" />Import Spond XLSX</Button>}
              <KotcPlayerManagement tournament={tournament} players={sessionPlayers} allPlayers={operationalPlayers} queryClient={queryClient} isTrialHost={isTrialHost} delegatedHost={delegatedHost} />
            </div>
            {sessionPlayers.length === 0 ? <div className="text-center py-4"><Users className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2"/><p className="text-xs text-muted-foreground">No players on this session roster yet.</p></div> : <div className="grid sm:grid-cols-2 gap-1 max-h-64 overflow-auto">
              {sessionPlayers.map((p, i) => <div key={p.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 bg-secondary/30"><span className="text-[10px] font-bold text-muted-foreground w-5">{i + 1}</span><span className="text-xs font-medium flex-1 truncate">{p.full_name}</span>{p.is_guest && <span className="text-[9px] uppercase rounded border px-1.5 py-0.5 text-amber-500 border-amber-400/30">Guest</span>}{p.dupr_rating != null && <span className="text-[10px] font-mono text-primary">DUPR {Number(p.dupr_rating).toFixed(2)}</span>}</div>)}
            </div>}
          </div>}
        </GlassCard>
      )}

      {/* KOTC V2 setup + live host view. Sporting state is server-authoritative. */}
      <KotcV2SessionView tournament={tournament} players={sessionPlayers} queryClient={queryClient} />

      {/* Self-register modal */}
      <PlayerRegisterModal
        open={selfRegisterOpen}
        onOpenChange={setSelfRegisterOpen}
        tournament={tournament}
        onRegistered={() => {
          queryClient.invalidateQueries({ queryKey: ['tournament', tournament.id] });
    if(delegatedHost)queryClient.invalidateQueries({queryKey:['kotc-event-host',tournament.id]});
          queryClient.invalidateQueries({ queryKey: ['players'] });
        }}
      />

      {/* Spond XLSX Import Modal */}
      <SpondXlsxImportModal
        open={xlsxOpen}
        onOpenChange={setXlsxOpen}
        tournament={tournament}
        onImported={() => {
          setXlsxOpen(false);
          queryClient.invalidateQueries({ queryKey: ['tournament', tournament.id] });
    if(delegatedHost)queryClient.invalidateQueries({queryKey:['kotc-event-host',tournament.id]});
          queryClient.invalidateQueries({ queryKey: ['players'] });
        }}
      />

      {/* Spond Import Modal */}
      <SpondImportModal
        open={spondOpen}
        onOpenChange={setSpondOpen}
        tournament={tournament}
        onImported={() => {
          queryClient.invalidateQueries({ queryKey: ['tournament', tournament.id] });
    if(delegatedHost)queryClient.invalidateQueries({queryKey:['kotc-event-host',tournament.id]});
          queryClient.invalidateQueries({ queryKey: ['players'] });
        }}
      />

      {/* Add Players Dialog */}
      <Dialog open={addPlayersOpen} onOpenChange={setAddPlayersOpen}>
        <DialogContent className="sm:max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground">Add Players</DialogTitle>
            <DialogDescription className="text-muted-foreground">Select players to register for King of the Court</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Input
              data-testid="kotc-player-search"
              placeholder="Search player by name…"
              value={playerSearch}
              onChange={e => setPlayerSearch(e.target.value)}
              className="bg-secondary border-border"
              autoFocus
            />
            <p className="text-[10px] text-muted-foreground">Active club players only · alphabetical · search runs on this device with no extra Base44 calls.</p>
          </div>
          <div className="max-h-64 overflow-auto space-y-1">
            {searchedAvailablePlayers.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-4">{playerSearch.trim() ? 'No active player matches that name' : 'All active players are already registered'}</p>
            )}
            {searchedAvailablePlayers.map(p => (
              <label key={p.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedPlayerIds.includes(p.id)}
                  onChange={e => setSelectedPlayerIds(prev => e.target.checked ? [...prev, p.id] : prev.filter(id => id !== p.id))}
                  className="rounded"
                />
                <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary">
                  {(p.full_name || 'P')[0]}
                </div>
                <span className="text-sm text-foreground flex-1">{p.full_name}</span>
                {p.dupr_rating != null && <span className="text-xs font-mono text-primary">DUPR {Number(p.dupr_rating).toFixed(2)}</span>}
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setPlayerSearch(''); setAddPlayersOpen(false); }}>Cancel</Button>
            <Button onClick={addPlayers} disabled={selectedPlayerIds.length === 0} className="bg-primary text-primary-foreground">
              Add {selectedPlayerIds.length} Players
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}