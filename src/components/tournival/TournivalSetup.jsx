import {personDisplayName,displayNameMap} from '@/lib/personDisplayName.mjs';
import React, { useState, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Hash, Play, Zap, Timer, Eye } from 'lucide-react';
import { cn } from '@/lib/utils';
import { estimateDuration, generateQualificationFixtures } from '@/lib/tournivalEngine';
import {tournivalCompassSetupError} from '@/lib/tournivalCompass';
import {seedOrderMatchesRoster,readTournamentSeedDraft,tournamentSeedDraftKey} from '@/lib/tournivalSeedHandoff.mjs';
import TournivalSeedOrder from './TournivalSeedOrder';
import TournivalFixtures from './TournivalFixtures';
import TournivalSchedule from './TournivalSchedule';
import TournivalHostGuide from './TournivalHostGuide';
import {usableDoublesCourts,estimateQualificationWaves,HOST_SETUP_MINUTES,HOST_PACK_MINUTES,HOST_STANDINGS_MINUTES} from '../../../base44/shared/tournivalHostGuide.js';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';

export function eventVenueMinutes(tournament, fallback=180) {
  const parse=t=>{if(!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(t||''))return null;const [h,m]=t.split(':').map(Number);return h*60+m;};
  const start=parse(tournament.event_start_time),end=parse(tournament.event_end_time);
  if(start===null||end===null||start===end)return fallback;
  return (end-start+1440)%1440;
}

const MATCH_FORMATS = [
  { value: 'timed_10', label: '10-min timed', icon: Timer, desc: 'Most points wins; if tied, the team serving at the horn wins.' },
  { value: 'timed_15', label: '15-min timed', icon: Timer, desc: 'Most points wins; if tied, the team serving at the horn wins.' },
  { value: 'first_11_by1', label: 'First to 11', icon: Hash, desc: 'Win by 1' },
  { value: 'first_11_by2', label: 'First to 11', icon: Hash, desc: 'Win by 2' },
];

export default function TournivalSetup({ players, tournament, onStart, isAdmin, locked, existingState, onSaveState, onScheduleSaved, onOpenSavedDraw, rehearsal=false, duprDisabled=false, rehearsalSeedHandoff=null }) {
  const courtMax = /doora[\s-]*barefield/i.test(tournament.location||'') ? 4 : 8;
  const [numCourts, setNumCourts] = useState(Math.min(courtMax,existingState?.numCourts || tournament.kotc_num_courts || 4));
  const [numRounds, setNumRounds] = useState(existingState?.qualificationGames || existingState?.numRounds || 4);
  const [playoffFormat,setPlayoffFormat]=useState(existingState?.playoffFormat==='compass'?'compass':'standard');
  const [knockoutPairs, setKnockoutPairs] = useState(existingState?.knockoutPairs || 8);
  const [venueMinutes, setVenueMinutes] = useState(eventVenueMinutes(tournament,existingState?.venueMinutes||180));
  const bookedWindow=tournament.event_start_time&&tournament.event_end_time?[tournament.event_start_time.slice(0,5),tournament.event_end_time.slice(0,5)]:null;
  const [matchMinutes, setMatchMinutes] = useState(existingState?.matchMinutes ?? 15);
  const [changeoverMinutes, setChangeoverMinutes] = useState(existingState?.changeoverMinutes ?? 2);
  const [matchFormat, setMatchFormat] = useState(existingState?.matchFormat || 'first_11_by1');
  const [duprEnabled, setDuprEnabled] = useState(existingState?.duprEnabled===true);
  const draftKey=tournamentSeedDraftKey(tournament,rehearsal);
  const [draft] = useState(()=>{
    if(!isAdmin||locked||(rehearsal&&existingState?.seedOrderConfirmed))return null;
    return readTournamentSeedDraft(window.localStorage,tournament,rehearsal,rehearsalSeedHandoff);
  });
  const [seedOrder, setSeedOrder] = useState(draft?.ids || existingState?.seedOrder || players.map(p => p.id));
  const [confirmedSeedSave, setSeedConfirmed] = useState(draft ? false : !!existingState?.seedOrderConfirmed);
  const seedConfirmed=confirmedSeedSave&&seedOrderMatchesRoster(seedOrder,players.map(p=>p.id));
  const [draftStatus,setDraftStatus]=useState(draft?'Saved ranking restored':'');
  const saveDraft=ids=>{
    try{localStorage.setItem(draftKey,JSON.stringify({ids,...(rehearsalSeedHandoff?{handoffId:rehearsalSeedHandoff}:{})}));setDraftStatus('Ranking saved on this device');}
    catch{setDraftStatus('Unable to save ranking on this device');}
  };
  const [saving, setSaving] = useState(false);
  const [confirmingSeeds,setConfirmingSeeds]=useState(false);
  const [confirmError,setConfirmError]=useState('');
  const [entryFee, setEntryFee] = useState(String(tournament.event_fee_amount ?? 0));
  const [feeSaving, setFeeSaving] = useState(false);
  const [feeSaveStatus, setFeeSaveStatus] = useState(null);
  const [playerStage,setPlayerStage]=useState(tournament.tournival_player_stage||'registration');
  const [playerVenue,setPlayerVenue]=useState(tournament.location||'');
  const [playerMapUrl,setPlayerMapUrl]=useState(tournament.event_map_url||'');
  const [playerArrival,setPlayerArrival]=useState(tournament.event_player_info||'');
  const [playerPhone,setPlayerPhone]=useState(tournament.event_contact_phone||'');
  const [playerPublishing,setPlayerPublishing]=useState(false);
  const useGalwayVenue=()=>{
    setPlayerVenue('St Joseph’s Doora Barefield GAA Sports Hall, Gurteen, Ennis, Co. Clare, V95 PD36');
    setPlayerMapUrl('https://maps.google.com/?q=V95+PD36');
    setPlayerArrival('When you arrive at Gurteen, head towards the right-hand side of the car park, towards the astroturf. There is ample parking on both sides, so park anywhere you can find a space.\n\nAs you drive in and face the main building, the entrance we are using is the very last door at the far right-hand end of the building, beside the astroturf pitch. It looks like an emergency exit rather than a main entrance. The door will be open.');
  };
  const savePlayerPublishing=async()=>{
    if(!isAdmin||rehearsal)return;
    setPlayerPublishing(true);
    try{
      const result=await base44.functions.invoke('legacyTournamentManager',{
        action:'set_tournival_player_publishing',tournamentId:tournament.id,
        stage:playerStage,venue:playerVenue,mapUrl:playerMapUrl,arrivalInfo:playerArrival,
        contactPhone:playerPhone,confirmPublication:true
      });
      if(!result.data?.success)throw Error(result.data?.error||'Could not save player-link details');
      toast.success('Player link publication stage and venue information saved');
      window.dispatchEvent(new CustomEvent('tournival-player-stage-updated',{detail:{tournamentId:tournament.id}}));
    }catch(e){toast.error(e.response?.data?.error||e.message||'Could not save player link')}
    finally{setPlayerPublishing(false)}
  };

  const saveEntryFee = async () => {
    if(rehearsal)return;
    const amount = Number(entryFee);
    if (!entryFee.trim() || !Number.isFinite(amount) || amount < 0 || amount > 10000 ||
        Math.round(amount * 100) !== amount * 100) {
      toast.error('Enter a valid EUR amount with up to two decimal places.');
      return;
    }
    setFeeSaveStatus(null);
    setFeeSaving(true);
    try {
      const response = await base44.functions.invoke('legacyTournamentManager', {
        tournamentId: tournament.id, action: 'set_tournival_entry_fee', amount, currency: 'EUR'
      });
      if (!response?.data?.success) throw Error(response?.data?.error || 'Could not update tournament fee.');
      setFeeSaveStatus({ok:true,message:`Event fee saved successfully — €${amount.toFixed(2)}`});
      toast.success('Tournival entry fee saved. New registrations will use this amount.');
      window.dispatchEvent(new CustomEvent('tournival-fee-updated', {detail:{tournamentId:tournament.id}}));
    } catch (error) {
      setFeeSaveStatus({ok:false,message:error?.response?.data?.error || error.message || 'Could not save fee.'});
      toast.error(error?.response?.data?.error || error.message || 'Could not save fee.');
    } finally { setFeeSaving(false); }
  };


  const numPlayers = players.length;
  const isValid = numPlayers >= 4;
  const playerMap = Object.fromEntries(players.map(p => [p.id, p]));
  const orderedPlayers = seedOrder.map(id => playerMap[id]).filter(Boolean);
  const missingPlayers = players.filter(p => !seedOrder.includes(p.id));
  const fullOrderedPlayers = [...orderedPlayers, ...missingPlayers];
  const currentSeedIds = fullOrderedPlayers.map(p => p.id);
  const seedLocked = locked;

  const maxKnockoutPairs=8; // Selection is a planning choice; validate actual roster before fixture generation.
  const selectedKnockoutPairs=playoffFormat==='compass'?8:Math.min(knockoutPairs,maxKnockoutPairs);
  const compassSetupError=tournivalCompassSetupError({playoffFormat,numCourts,knockoutPairs:selectedKnockoutPairs});
  const qualificationWaves=estimateQualificationWaves(numPlayers,numCourts,numRounds);
  const duration = estimateDuration({ numPlayers, numCourts, numRounds: qualificationWaves, matchFormat,
    knockoutPairs:selectedKnockoutPairs, playoffFormat, matchMinutes: matchFormat.startsWith('timed_') ? undefined : matchMinutes, changeoverMinutes, venueMinutes,setupMinutes:HOST_SETUP_MINUTES,breakMinutes:HOST_PACK_MINUTES+HOST_STANDINGS_MINUTES });
  const activePlayers=usableDoublesCourts(numPlayers,numCourts)*4;
  const benchPlayers = Math.max(0, numPlayers - activePlayers);

  const hasSavedDraw=!!existingState?.rounds?.length||!!existingState?.drawPreparedAt;
  const handleStart = async () => {
    if(hasSavedDraw){onOpenSavedDraw?.();return;}
    const compassStartError=tournivalCompassSetupError({playoffFormat,numCourts,knockoutPairs:selectedKnockoutPairs,players:numPlayers});
    if(compassStartError){toast.error(compassStartError);return;}
    if (!isValid) { toast.error('Add at least 4 players to start.'); return; }
    if (numPlayers < selectedKnockoutPairs * 2) { toast.error(`At least ${selectedKnockoutPairs*2} players are required for the selected knockout stage.`); return; }
    if (!seedConfirmed) { toast.error('Confirm seed order before generating fixtures.'); return; }
    if(previewError||!previewRounds.length){toast.error('Resolve the draw preview before starting.');return;}
    setSaving(true);
    try { await onStart({ numCourts: Number(numCourts), numRounds: Number(numRounds), qualificationGames: Number(numRounds), matchFormat, duprEnabled, knockoutPairs:selectedKnockoutPairs, playoffFormat, seedOrder: currentSeedIds, venueMinutes, matchMinutes: duration.matchMinutes, changeoverMinutes });
    } catch(e){toast.error(e.message||"Unable to generate fixtures");} finally {setSaving(false);}
  };

  const handleSeedReorder = (ids) => {
    setSeedOrder(ids);
    setSeedConfirmed(false);
    setConfirmError('');
    saveDraft(ids);
  };

  const handleSortByRanking = () => {
    handleSeedReorder([...fullOrderedPlayers].sort((a, b) => (b.skill_rating || 0) - (a.skill_rating || 0)).map(p => p.id));
  };

  const handleRandomise = () => {
    const shuffled = [...fullOrderedPlayers];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    handleSeedReorder(shuffled.map(p => p.id));
  };

  const handleReset = () => {
    handleSeedReorder(players.map(p => p.id));
  };

  const setupSignature=JSON.stringify([Number(numCourts),Number(numRounds),matchFormat,!duprDisabled&&duprEnabled,selectedKnockoutPairs,playoffFormat,venueMinutes,duration.matchMinutes,changeoverMinutes]);
  const [savedSetupSignature,setSavedSetupSignature]=useState(()=>existingState?.numCourts?JSON.stringify([Number(existingState.numCourts),Number(existingState.qualificationGames||existingState.numRounds||4),existingState.matchFormat,!duprDisabled&&existingState.duprEnabled===true,existingState.knockoutPairs,existingState.playoffFormat||'standard',existingState.venueMinutes,existingState.matchMinutes,existingState.changeoverMinutes]):null);
  const setupSaved=savedSetupSignature===setupSignature;
  const setupBlockedReason=compassSetupError||(numPlayers<selectedKnockoutPairs*2
    ? `You need ${selectedKnockoutPairs*2} registered players for ${playoffFormat==='compass'?'Compass':selectedKnockoutPairs+' playoff pairs'}. There ${numPlayers===1?'is':'are'} ${numPlayers} now. Add the remaining players in People & Access → Check-in or choose a smaller Standard knockout.`
    : (!duration.valid?duration.error:''));
  const [setupSaveError,setSetupSaveError]=useState('');
  const handleSaveSetup = async () => {
    if(saving||locked||!isAdmin||!onSaveState||compassSetupError)return;
    setSaving(true);setSetupSaveError('');
    try {
      await onSaveState({...existingState,numCourts:Number(numCourts),numRounds:Number(numRounds),qualificationGames:Number(numRounds),matchFormat,duprEnabled:!duprDisabled&&duprEnabled,knockoutPairs:selectedKnockoutPairs,playoffFormat,venueMinutes,matchMinutes:duration.matchMinutes,changeoverMinutes,playerIds:existingState?.playerIds||players.map(p=>p.id),rounds:existingState?.rounds||[],results:existingState?.results||{},currentRound:existingState?.currentRound||0});
      setSavedSetupSignature(setupSignature);
      toast.success('Tournament setup saved');
    }catch(e){setSetupSaveError(e.message||'Unable to save setup');toast.error(e.message||'Unable to save setup')}finally{setSaving(false)}
  };
  const handleConfirmSeeds = async () => {
    if(confirmingSeeds)return;
    setConfirmingSeeds(true);setConfirmError('');
    try {
    if (onSaveState) {
      await onSaveState({ ...(existingState || {}), seedOrder: currentSeedIds, seedOrderConfirmed: true, seedOrderLocked: false, playerIds: currentSeedIds, rounds: existingState?.rounds || [], numCourts: Number(numCourts), numRounds: Number(numRounds), qualificationGames: Number(numRounds), matchFormat, duprEnabled, knockoutPairs:selectedKnockoutPairs, playoffFormat, venueMinutes, matchMinutes: duration.matchMinutes, changeoverMinutes, results: existingState?.results || {}, currentRound: existingState?.currentRound || 0 });
    }
    if(!rehearsal){try{localStorage.removeItem(draftKey)}catch{}}else saveDraft(currentSeedIds);
    setSeedOrder(currentSeedIds);
    setSeedConfirmed(true);
    toast.success('Seed order confirmed');
    } catch(e){setSeedConfirmed(false);setConfirmError(e.message||'Unable to confirm seed order. Please retry.');} finally{setConfirmingSeeds(false);}
  };

  const handleUnlockSeeds = async () => {
    const ok = window.confirm('Unlocking seed order may change existing fixtures. Continue?');
    if (!ok || !existingState || !onSaveState) return;
    await onSaveState({ ...existingState, seedOrderLocked: false });
    toast.success('Seed order unlocked');
  };

  const {rounds:previewRounds,error:previewError} = useMemo(()=>{
    if(hasSavedDraw||!seedConfirmed)return {rounds:[],error:''};
    try{return {rounds:generateQualificationFixtures(currentSeedIds,Number(numCourts),Number(numRounds)),error:''};}
    catch(e){return {rounds:[],error:e.message||'Draw unavailable'};}
  },[hasSavedDraw,seedConfirmed,JSON.stringify(currentSeedIds),numCourts,numRounds]);
  const previewMap = Object.fromEntries(players.map(p => [p.id, personDisplayName(p.full_name) || p.id]));

  return (
    <div className="space-y-4">
      {/* Stats summary */}
      <div className="glass rounded-xl p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-8 h-8 rounded-lg bg-accent/20 flex items-center justify-center">
            <Zap className="w-4 h-4 text-accent" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Tournival Setup</p>
            <p className="text-xs text-muted-foreground">{numPlayers} {rehearsal?'checked in for rehearsal':'in the playing roster'}</p>
          </div>
        </div>
        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="glass rounded-lg p-3">
            <p className="text-xl font-bold text-foreground">{numPlayers}</p>
            <p className="text-[10px] text-muted-foreground">Players</p>
          </div>
          <div className="glass rounded-lg p-3">
            <p className="text-xl font-bold text-primary">{activePlayers}</p>
            <p className="text-[10px] text-muted-foreground">Active</p>
          </div>
          <div className="glass rounded-lg p-3">
            <p className={cn('text-xl font-bold', benchPlayers > 0 ? 'text-yellow-400' : 'text-primary')}>{benchPlayers}</p>
            <p className="text-[10px] text-muted-foreground">Bench</p>
          </div>
          <div className="glass rounded-lg p-3">
            <p className="text-xl font-bold text-accent">{duration.valid ? duration.formatted : 'Check setup'}</p>
            <p className="text-[10px] text-muted-foreground">Est. duration</p>
          </div>
        </div>
      </div>

      <TournivalSchedule key={tournament.id} tournament={tournament} rehearsal={rehearsal} isAdmin={isAdmin}
        onSaved={times=>{setVenueMinutes(eventVenueMinutes(times));onScheduleSaved?.(times);}} />

      {/* Persistent personal player link — organiser chooses when competition
          sections are released. No separate links or hidden data leakage. */}
      {!rehearsal&&<section className="glass rounded-xl p-5 space-y-3">
        <h3 className="font-semibold">Player link · staged publication</h3>
        <p className="text-xs text-muted-foreground">Galway-style journey: registration, venue and contact first. Competition sections stay hidden until you release them. The player's personal link never changes.</p>
        <Label htmlFor="tournival-player-stage">Information visible to players</Label>
        <Select value={playerStage} onValueChange={setPlayerStage} disabled={!isAdmin||playerPublishing}>
          <SelectTrigger id="tournival-player-stage"><SelectValue/></SelectTrigger>
          <SelectContent>
            <SelectItem value="registration">Registration & Venue only (default)</SelectItem>
            <SelectItem value="fixtures">Release qualification fixtures</SelectItem>
            <SelectItem value="live">Live matches and scores</SelectItem>
            <SelectItem value="knockout">Release knockout</SelectItem>
            <SelectItem value="results">Final tournament results</SelectItem>
          </SelectContent>
        </Select>
        <Button type="button" variant="outline" disabled={!isAdmin||playerPublishing} onClick={useGalwayVenue}>Use approved St Joseph's Doora Barefield directions</Button>
        <Label htmlFor="tournival-player-venue">Venue and address</Label>
        <Input id="tournival-player-venue" value={playerVenue} onChange={e=>setPlayerVenue(e.target.value)} disabled={!isAdmin}/>
        <Label htmlFor="tournival-player-map">Google Maps directions URL</Label>
        <Input id="tournival-player-map" value={playerMapUrl} onChange={e=>setPlayerMapUrl(e.target.value)} disabled={!isAdmin}/>
        <Label htmlFor="tournival-player-arrival">Parking and entrance instructions</Label>
        <textarea id="tournival-player-arrival" rows={5} maxLength={2000} value={playerArrival} onChange={e=>setPlayerArrival(e.target.value)} disabled={!isAdmin} className="w-full rounded-md border bg-secondary px-3 py-2 text-sm"/>
        <Label htmlFor="tournival-player-phone">Event contact phone</Label>
        <Input id="tournival-player-phone" type="tel" value={playerPhone} onChange={e=>setPlayerPhone(e.target.value)} disabled={!isAdmin}/>
        <Button onClick={savePlayerPublishing} disabled={!isAdmin||playerPublishing} type="button">{playerPublishing?'Saving…':'Save player link & release stage'}</Button>
      </section>}

      {/* Event-scoped checkout configuration: never changes the connected club gateway. */}
      {!rehearsal&&<div className="glass rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-foreground">Event entry fee · Clare Pickleball SumUp (club account)</h3>
        <p className="text-xs text-muted-foreground">Choose the fee for this tournament only. Free events do not create a SumUp checkout. The amount is locked once the first registration is received.</p>
        <div className="flex items-end gap-3 flex-wrap">
          <div className="w-40">
            <Label className="text-xs text-muted-foreground" htmlFor="tournival-event-fee">Entry fee (€)</Label>
            <Input id="tournival-event-fee" type="number" min="0" max="10000" step="0.01"
              value={entryFee} onChange={e=>{setEntryFee(e.target.value);setFeeSaveStatus(null);}}
              disabled={!isAdmin || feeSaving || !!existingState?.rounds?.length} />
          </div>
          <Button type="button" variant="outline" onClick={saveEntryFee}
            disabled={!isAdmin || feeSaving || !!existingState?.rounds?.length}>
            {feeSaving?'Saving…':'Save event fee'}
          </Button>
        </div>
        {feeSaveStatus && <p role="status" className={`text-sm font-medium ${feeSaveStatus.ok?'text-green-600':'text-red-600'}`}>{feeSaveStatus.message}</p>}
        <p className="text-xs text-muted-foreground">Payment account is selected from this event's tenant and host club at checkout, not from a manually entered merchant ID.</p>
      </div>}

      {/* Configuration */}
      <div className="glass rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-foreground">Session Configuration</h3>
        {isAdmin&&!locked&&!existingState?.rounds?.length&&!existingState?.actualStartedAt&&!existingState?.drawPreparedAt&&
          <TournivalHostGuide tournamentId={rehearsal?tournament.rehearsalEventId:tournament.id} rehearsal={rehearsal} playerCount={numPlayers}
            availableCourts={numCourts} venueMinutes={venueMinutes} changeoverMinutes={changeoverMinutes} onUse={plan=>{
              setNumCourts(plan.courts);setNumRounds(plan.qualification);setPlayoffFormat(plan.playoffFormat);
              setKnockoutPairs(plan.knockoutPairs);setMatchFormat(plan.matchFormat);setMatchMinutes(plan.matchMinutes);
            }}/>
        }
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label htmlFor="tournival-player-count" className="text-xs text-muted-foreground">Number of players</Label>
            <Input id="tournival-player-count" readOnly value={numPlayers} className="mt-1 bg-secondary border-border"/>
            <p className="mt-1 text-xs text-muted-foreground">{rehearsal?'From yellow rehearsal check-in.':'From the playing roster in People & Access.'}</p>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Number of Courts</Label>
            <Input
              type="number" min={1} max={courtMax}
              value={numCourts}
              onChange={e => setNumCourts(Math.max(1, Math.min(courtMax, Number(e.target.value))))}
              className="mt-1 bg-secondary border-border"
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Qualification matches per player</Label>
            <Select value={String(numRounds)} onValueChange={v => setNumRounds(Number(v))}>
              <SelectTrigger className="mt-1 bg-secondary border-border"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[2, 3, 4, 5, 6].map(n => <SelectItem key={n} value={String(n)}>{n} matches</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label className="text-xs text-muted-foreground">Pairs qualifying for knockout stage</Label>
            <Select disabled={playoffFormat==='compass'} value={String(selectedKnockoutPairs)} onValueChange={v=>setKnockoutPairs(Number(v))}>
              <SelectTrigger className="mt-1 bg-secondary border-border"><SelectValue/></SelectTrigger>
              <SelectContent>{[2,4,8].map(n=>
                <SelectItem key={n} value={String(n)}>{n===2?'2 pairs — Final only':n===4?'4 pairs — 2 semi-finals + final':'8 pairs — Quarter-finals, semi-finals + final'}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="tournival-playoff-format" className="text-xs text-muted-foreground">Playoff format</Label>
            <Select value={playoffFormat} disabled={locked||!isAdmin} onValueChange={setPlayoffFormat}>
              <SelectTrigger id="tournival-playoff-format" className="mt-1 bg-secondary border-border"><SelectValue/></SelectTrigger>
              <SelectContent><SelectItem value="standard">Standard knockout</SelectItem><SelectItem value="compass">Compass · everyone keeps playing</SelectItem></SelectContent>
            </Select>
          </div>
        </div>
        {playoffFormat==='compass'&&<div className="rounded-lg border p-3 text-xs space-y-1" aria-label="Compass format">
          <p>Four courts, eight fixed pairs: quarter-final winners go to Cup semis and losers go to Plate semis. Everyone plays for a place.</p>
          <p>For a 90-minute club booking, plan on 16 players and two qualifying rounds if you want ten-minute games and the full Compass.</p>
          {compassSetupError&&<p role="alert" className="text-destructive">{compassSetupError}</p>}
        </div>}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label className="text-xs text-muted-foreground">Venue booked (minutes)</Label>
            {bookedWindow&&<p className="text-xs text-muted-foreground">Booked venue: {bookedWindow.join('–')} Dublin time.</p>}
            <Select value={String(venueMinutes)} onValueChange={v => setVenueMinutes(Number(v))}>
              <SelectTrigger className="mt-1 bg-secondary border-border"><SelectValue /></SelectTrigger>
              <SelectContent>{[...new Set([...Array.from({ length: 15 }, (_, i) => 60 + i * 30), Number(venueMinutes)])].sort((a,b)=>a-b).map(n =>
                <SelectItem key={n} value={String(n)}>{n} min</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Changeover (minutes)</Label>
            <Input type="number" min={0} max={30} value={changeoverMinutes}
              onChange={e => setChangeoverMinutes(Math.max(0, Math.min(30, Number(e.target.value))))}
              className="mt-1 bg-secondary border-border" />
          </div>
          {!matchFormat.startsWith('timed_') && <div>
            <Label className="text-xs text-muted-foreground">Estimated match duration (minutes)</Label>
            <Input type="number" min={1} max={90} value={matchMinutes}
              onChange={e => setMatchMinutes(Math.max(1, Math.min(90, Number(e.target.value))))}
              className="mt-1 bg-secondary border-border" />
            <p className="text-xs text-muted-foreground mt-1">Planning estimate, not a match time limit.</p>
          </div>}
        </div>
        <div>
          <Label className="text-xs text-muted-foreground mb-2 block">Match Format</Label>
          <div className="grid grid-cols-2 gap-2">
            {MATCH_FORMATS.map(f => (
              <label key={f.value} className={cn(
                'flex items-center gap-2.5 p-3 rounded-lg border cursor-pointer transition-all',
                matchFormat === f.value ? 'border-primary bg-primary/5' : 'border-border hover:border-muted-foreground'
              )}>
                <input type="radio" name="matchFormat" value={f.value} checked={matchFormat === f.value}
                  onChange={() => setMatchFormat(f.value)} className="sr-only" />
                <f.icon className={cn('w-3.5 h-3.5 shrink-0', matchFormat === f.value ? 'text-primary' : 'text-muted-foreground')} />
                <div>
                  <p className="text-xs font-medium text-foreground">{f.label}</p>
                  <p className="text-[10px] text-muted-foreground">{f.desc}</p>
                </div>
              </label>
            ))}
          </div>
        </div>
      </div>

      {<label className="flex items-center gap-2 text-xs glass rounded-xl p-4">
        <input type="checkbox" checked={!duprDisabled&&duprEnabled} disabled={duprDisabled||locked||!isAdmin} onChange={e=>setDuprEnabled(e.target.checked)}/>
        <span>DUPR reporting: {!duprDisabled&&duprEnabled ? "On" : "Off"}. {rehearsal ? "Disabled during rehearsal." : "Optional reporting review after the event; unrated or unlinked players can participate."}</span>
      </label>}

      {isAdmin&&!locked&&<div className="space-y-1"><Button disabled={saving||setupSaved||!!setupBlockedReason} className={setupSaved?'bg-green-100 text-green-900 border border-green-300 disabled:opacity-100':''} onClick={handleSaveSetup}>{saving?'Saving…':setupSaved?'✓ Setup Saved':'Save Setup'}</Button><p role="status" className={setupSaved?'text-xs text-green-700':'text-xs text-muted-foreground'}>{setupSaved?(rehearsal?'Rehearsal settings saved on this device.':'All tournament settings saved.'):'Tournament settings have unsaved changes.'}</p>{setupBlockedReason&&<p role="alert" className="text-sm text-destructive">{setupBlockedReason}</p>}{setupSaveError&&<p role="alert" className="text-sm text-destructive">{setupSaveError}</p>}</div>}
      {/* Seed ordering */}
      {isAdmin&&draftStatus&&<p role="status" className="text-xs text-muted-foreground">{draftStatus}</p>}
      <TournivalSeedOrder
        orderedPlayers={fullOrderedPlayers}
        locked={seedLocked}
        confirmed={seedConfirmed}
        confirming={confirmingSeeds}
        confirmError={confirmError}
        isAdmin={isAdmin}
        onReorder={handleSeedReorder}
        onSortByRanking={handleSortByRanking}
        onRandomise={handleRandomise}
        onReset={handleReset}
        onConfirm={handleConfirmSeeds}
        onUnlock={handleUnlockSeeds}
      />

      {/* Draw preview */}
      {previewError&&<p role="alert" className="text-sm text-destructive">Draw preview unavailable: {previewError}. Current roster: {currentSeedIds.length} players, {numCourts} courts, {numRounds} games each. Check the roster and settings; your ranking is retained.</p>}
      {seedConfirmed && previewRounds.length > 0 && (
        <div className="space-y-3">
          <div className="glass rounded-xl p-4 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
              <Eye className="w-4 h-4 text-primary" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">Draw Preview</p>
              <p className="text-xs text-muted-foreground">Preview uses the confirmed seed order below.</p>
            </div>
          </div>
          <TournivalFixtures rounds={previewRounds} playerMap={previewMap} isAdmin={false} dynamic numCourts={numCourts} />
        </div>
      )}

      {/* Duration breakdown */}
      <div className="glass rounded-xl p-4">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Estimated Timeline</p>
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Group stage ({numRounds} matches each; {qualificationWaves} court waves)</span>
            <span className="text-foreground font-medium">{duration.groupMinutes}min</span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">{playoffFormat==='compass'?'Compass playoffs':selectedKnockoutPairs>=4?'Knockout including final and bronze playoff':'Knockout including final'} ({duration.knockoutMatches || 0} matches)</span>
            <span className="text-foreground font-medium">{duration.knockoutMinutes}min</span>
          </div>
          <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Setup, standings, transition and pack-down</span><span>{(duration.setupMinutes || 0) + (duration.breakMinutes || 0) + (duration.changeoverMinutes || 0)}min</span></div>
          <div className="h-px bg-border" />
          <div className="flex items-center justify-between text-sm font-semibold">
            <span className="text-foreground">Total</span>
            <span className="text-primary">{duration.valid ? duration.formatted : 'Check setup'}</span>
          </div>
          {duration.valid && !duration.fitsBooking && <p role="alert" className="text-xs text-amber-400">Warning: estimated overrun {duration.overrunMinutes} min beyond {venueMinutes}-minute booking. Host can still proceed.</p>}
          {!duration.valid && <p role="alert" className="text-xs text-destructive">{duration.error}</p>}
        </div>
      </div>

      {numPlayers < 4 && (
        <div className="glass rounded-xl p-4 text-center">
          <p className="text-xs text-muted-foreground">Add at least 4 players to start a Tournival session.</p>
        </div>
      )}

      {hasSavedDraw?<section className="rounded-xl border p-4 space-y-2" aria-label="Saved qualification draw">
        <p className="font-semibold">Your qualification draw is already saved.</p>
        <p className="text-sm text-muted-foreground">Open it in Draw &amp; Courts to see your existing pairings.</p>
        {onOpenSavedDraw&&<Button type="button" onClick={onOpenSavedDraw}>Open saved draw</Button>}
      </section>:<Button
        className="w-full bg-primary text-primary-foreground hover:bg-primary/90 gap-2 h-12"
        onClick={handleStart}
        disabled={!isValid || saving || !seedConfirmed || !duration.valid || !!previewError || !!compassSetupError || !previewRounds.length}
      >
        {saving
          ? <><div className="w-4 h-4 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" /> Generating Fixtures…</>
          : <><Play className="w-4 h-4" /> {seedConfirmed ? (rehearsal?'Generate Fixtures & Start':'Prepare qualification draw') : 'Confirm seed order first'}</>
        }
      </Button>}
    </div>
  );
}