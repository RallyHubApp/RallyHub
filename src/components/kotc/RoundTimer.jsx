import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Maximize2, Minimize2, Move, Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { base44 } from '@/api/base44Client';
import { NATIVE_HALL_VOICE_MODE, warmRallyHubVoiceInventory, waitRallyHubFemaleVoices, chooseRallyHubVoice, isIdentifiedFemaleRallyHubVoice, speakRallyHub } from '@/lib/rallyHubHallAudio.js';

import { createKotcAnnouncementPriority, readKotcPriority, writeKotcPriority } from '@/lib/kotcAnnouncementPriority.mjs';

const DEFAULT_PLAY_MINUTES = 8;
const DEFAULT_REST_MINUTES = 2;

// Resolved KOTC announcement settings do not change from round to round.
// Cache per session for ten minutes so remounting the live timer never creates
// two provider reads on every round. A failed request is never cached.
const announcementCache = new Map();
function resolvedKotcAnnouncements(sessionId) {
  const key = String(sessionId || 'unassigned');
  const cached = announcementCache.get(key);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.promise;
  if (announcementCache.size > 12) announcementCache.clear();
  const promise = base44.functions.invoke('announcementSettings', { action:'resolved', module:'kotc' })
    .then(res => res.data?.byKey || {})
    .catch(error => { if (announcementCache.get(key)?.promise === promise) announcementCache.delete(key); throw error; });
  announcementCache.set(key, {at:Date.now(), promise});
  return promise;
}


function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function createAudioContext() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return null;
  if (window.__rallyhubAudioContext) return window.__rallyhubAudioContext;
  const ctx = new AudioContext();
  window.__rallyhubAudioContext = ctx;
  return ctx;
}

function beep(ctx, frequency, start, duration, volume) {
  if (!ctx) return;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = 'square';
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.04);
}

function playSignal(ctx, type, volume) {
  if (!ctx) return;
  const now = ctx.currentTime;
  if (type === 'shared-start') {
    [0, 0.22, 0.44].forEach(offset => beep(ctx, 880, now + offset, 0.16, volume));
    return;
  }
  if (type === 'start') {
    beep(ctx, 880, now, 0.18, volume);
    beep(ctx, 1175, now + 0.22, 0.22, volume);
    return;
  }
  if (type === 'warning') {
    beep(ctx, 740, now, 0.14, volume * 0.8);
    return;
  }
  beep(ctx, 440, now, 0.22, volume);
  beep(ctx, 440, now + 0.28, 0.22, volume);
  beep(ctx, 330, now + 0.56, 0.35, volume);
}

function sayRoundTimer(text, {interrupt=true,voiceMode=NATIVE_HALL_VOICE_MODE,...callbacks}={}) {
  // Use the same shared RallyHub announcer profile as Interclub and future formats.
  return speakRallyHub(text, { volume: 1, voiceMode, interrupt,...callbacks });
}

function playSharedStartAnnouncement(ctx, volume, speak) {
  playSignal(ctx, 'shared-start', volume);
  return window.setTimeout(() => speak('Start round.'), 680);
}

export function YellowTournivalSoundCheck() {
  const [message,setMessage]=useState('');
  const pending=useRef(null);
  useEffect(()=>{
    const unwatch=warmRallyHubVoiceInventory();
    return()=>{unwatch();pending.current?.abort();};
  },[]);
  const test=async()=>{
    if(pending.current)return;
    const check=new AbortController();
    pending.current=check;
    const ctx=createAudioContext();
    try {
      if(ctx?.state==='suspended')await ctx.resume();
      if(check.signal.aborted)return;
      setMessage('Checking the speaker and looking for a female English voice…');
      const inventory=waitRallyHubFemaleVoices(1250,check.signal);
      const cue=await new Promise(resolve=>{
        const cancel=()=>{clearTimeout(timer);resolve(null);};
        const timer=playSharedStartAnnouncement(ctx,1,text=>{check.signal.removeEventListener('abort',cancel);resolve(text);});
        check.signal.addEventListener('abort',cancel,{once:true});
      });
      const voices=await inventory;
      if(check.signal.aborted||!cue)return;
      const accepted=speakRallyHub(cue,{voiceMode:NATIVE_HALL_VOICE_MODE,voices,onSelection:voice=>{
        setMessage(isIdentifiedFemaleRallyHubVoice(voice)
          ?'Female English voice selected: '+voice.name+'.'
          :voice?'No female English voice detected. Using '+voice.name+'.'
          :'No female English voice detected. Using the default device voice.');
      },onError:()=>{if(!check.signal.aborted)setMessage('The speech did not play. Check this device’s speaker and try again.');}});
      if(!accepted)setMessage('Speech is unavailable in this browser.');
    } catch {if(!check.signal.aborted)setMessage('Could not play audio. Check this device’s speaker and try again.');}
    finally{if(pending.current===check)pending.current=null;}
  };
  return <section className="space-y-1">
    <Button type="button" variant="outline" onClick={test}><Volume2 aria-hidden="true" className="mr-2 h-4 w-4"/>Test speaker and spoken announcement</Button>
    <p role="status" className="text-sm text-muted-foreground">{message||'Sound only. No rounds or scores will change.'}</p>
  </section>;
}

export function KotcSoundCheck({ compact = false }) {
  const [checking,setChecking]=useState(false);
  const [priorityEnabled,setPriorityEnabled]=useState(()=>readKotcPriority());
  const [status,setStatus]=useState('');
  const pending=useRef(null);
  const priorityRef=useRef(null);
  const timers=useRef([]);
  useEffect(()=>{
    const unwatch=warmRallyHubVoiceInventory();
    return()=>{unwatch();pending.current?.abort();timers.current.forEach(clearTimeout);priorityRef.current?.release();if(pending.current)window.speechSynthesis?.cancel?.();};
  },[]);
  const toggle=event=>{const value=event.target.checked;writeKotcPriority(value);setPriorityEnabled(value);setStatus('');};
  const testSound=async()=>{
    if(pending.current)return;
    const check=new AbortController();pending.current=check;setChecking(true);setStatus('');
    const priority=createKotcAnnouncementPriority({onMode:mode=>{
      if(!check.signal.aborted)setStatus(mode==='audio-session'?'Priority requested. Listen for the music to quieten and return.':mode==='short-media'?'Trying short-sound priority on this browser. Listen for the music to quieten and return.':'Priority was unavailable. Normal announcement may still play.');
    }});priorityRef.current=priority;
    const finish=message=>{
      if(check.signal.aborted||pending.current!==check)return;
      timers.current.forEach(clearTimeout);timers.current=[];priority.release();pending.current=null;setChecking(false);
      if(message)setStatus(message);
    };
    try {
      const ctx=createAudioContext();
      if(ctx?.state==='suspended')ctx.resume().catch(()=>{});
      if(check.signal.aborted)return;
      if(!priorityEnabled){
        const inventory=waitRallyHubFemaleVoices(1250,check.signal);
        playSignal(ctx,'start',1);if('vibrate' in navigator)navigator.vibrate(120);
        const [voices]=await Promise.all([inventory,new Promise(resolve=>window.setTimeout(resolve,500))]);
        if(check.signal.aborted)return;
        if(!speakRallyHub('5, 4, 3, 2, 1. Hand in your scores.',{volume:1,voiceMode:NATIVE_HALL_VOICE_MODE,voices,onEnd:()=>finish('Announcement finished.'),onError:()=>finish('Speech did not play. Check this device’s volume and voice.')}))finish('Speech is unavailable in this browser.');
        else timers.current.push(setTimeout(()=>finish('Announcement test complete. Check whether you heard it.'),12000));
        return;
      }
      // Start immediately from the real button gesture; use the same number
      // cues and end instruction as the timed KOTC round, not a 10-minute wait.
      const ticket=priority.begin();priority.cue('countdown',1);
      const voices=chooseRallyHubVoice(window.speechSynthesis?.getVoices?.()||[],NATIVE_HALL_VOICE_MODE);
      const say=(text,opts)=>speakRallyHub(text,{volume:1,voiceMode:NATIVE_HALL_VOICE_MODE,voices:voices?[voices]:undefined,interrupt:false,...opts});
      for(let n=5;n>=1;n--)timers.current.push(setTimeout(()=>{if(!check.signal.aborted)say(String(n))},(5-n)*1000));
      timers.current.push(setTimeout(()=>{
        if(check.signal.aborted)return;
        priority.cue('end',1,()=>playSignal(ctx,'end',1));
        const start=Date.now(),end=()=>{priority.finish(ticket,Math.max(0,3500-(Date.now()-start)));timers.current.push(setTimeout(()=>finish('Test finished. Did the music lower and return to normal?'),Math.max(0,3600-(Date.now()-start))));};
        if(!say('Hand in your scores.',{onEnd:end,onError:end}))end();
      },5000));
      timers.current.push(setTimeout(()=>finish('Test ended. Check whether the announcement and music were audible.'),12500));
    }catch{finish('Could not play audio. Check the speaker and try again.');}
  };
  return <div data-testid="kotc-sound-check" className={cn('rounded-xl border border-primary/25 bg-primary/5', compact ? 'p-2' : 'p-3')}>
    <div className="space-y-3">
      <div><p className="text-sm font-bold">Audio & announcements check</p><p className="text-xs text-muted-foreground mt-1">5, 4, 3, 2, 1. Hand in your scores.</p></div>
      <label className="flex items-center gap-3 min-h-12 cursor-pointer"><input data-testid="kotc-announcement-priority" type="checkbox" className="w-6 h-6 accent-primary" checked={priorityEnabled} disabled={checking} onChange={toggle}/><span><span className="block font-semibold text-sm">Announcement Priority</span><span className="block text-xs text-muted-foreground">Try to lower music during announcements. Device only; browser support varies.</span></span></label>
      <Button type="button" variant="outline" className="w-full min-h-12" onClick={testSound} disabled={checking}><Volume2 className="w-4 h-4 mr-2"/>{checking?'Playing…':'Test Full Announcement'}</Button>
      <p role="status" className="text-xs text-muted-foreground">{status||'Play music first, then test. No match or score changes.'}</p>
    </div>
  </div>;
}

export function RoundMinuteButtons({minutes,onAdjust,disabled=false,className}){
  return <div className={cn('grid grid-cols-2 gap-2',className)}>
    <Button type="button" variant="outline" className="min-h-11" disabled={disabled || minutes <= 1} onClick={() => onAdjust(-1)}>− 1 min</Button>
    <Button type="button" variant="outline" className="min-h-11" disabled={disabled || minutes >= 60} onClick={() => onAdjust(1)}>+ 1 min</Button>
  </div>;
}

export default function RoundTimer({
  disabled = false,
  playMinutes = DEFAULT_PLAY_MINUTES,
  restMinutes = DEFAULT_REST_MINUTES,
  enabled = true,
  autoStart = false,
  autoStartKey = null,
  autoFullscreen = false,
  onAutoStartHandled = null,
  sessionId = null,
  roundId = null,
  adjustable = false,
  localClock = false,
  renderFreshStart = null,
  sharedStartCue = false,
  recordedSharedStartAt = null,
  preferFemaleEnglish = false,
  slim = false,
  kotcAnnouncementPriority = false,
  rehearsalSeconds = null,
}) {
  const [adjustedMinutes, setAdjustedMinutes] = useState(null);
  const [localStarted, setLocalStarted] = useState(false);
  const targetMinutes = adjustedMinutes ?? Math.max(1, Number(playMinutes) || DEFAULT_PLAY_MINUTES);
  const shortPractice=localClock&&Number.isInteger(rehearsalSeconds)&&rehearsalSeconds>=6&&rehearsalSeconds<=60;
  const playSeconds = shortPractice ? rehearsalSeconds : targetMinutes * 60;
  const restSeconds = Math.max(0, Number(restMinutes) || 0) * 60;
  const [phase, setPhase] = useState('play');
  const [seconds, setSeconds] = useState(playSeconds);
  const [running, setRunning] = useState(false);
  const volume = 1;
  const [fullscreen, setFullscreen] = useState(false);
  const [floating, setFloating] = useState(false);
  const [position, setPosition] = useState({ x: 12, y: 76 });
  const [audioReady, setAudioReady] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [announcementByKey, setAnnouncementByKey] = useState({});
  const [femaleVoiceAvailable,setFemaleVoiceAvailable]=useState(null);
  const speak=(text, options)=>sayRoundTimer(text,{...options,voiceMode:NATIVE_HALL_VOICE_MODE});
  const priorityRef=useRef(null);
  if(!priorityRef.current)priorityRef.current=createKotcAnnouncementPriority();
  const priority=priorityRef.current;
  const priorityOn=()=>kotcAnnouncementPriority&&readKotcPriority();
  useEffect(()=>warmRallyHubVoiceInventory(voices=>{
    if(preferFemaleEnglish)setFemaleVoiceAvailable(isIdentifiedFemaleRallyHubVoice(chooseRallyHubVoice(voices,NATIVE_HALL_VOICE_MODE)));
  }),[preferFemaleEnglish]);

  const audioRef = useRef(null);
  const timerRef = useRef(null);
  const deadlineRef = useRef(null);
  const lastAnnouncedRef = useRef(new Set());
  const wakeLockRef = useRef(null);
  const dragRef = useRef(null);
  const autoStartedKeyRef = useRef(null);
  const hydratedRef = useRef(false);
  const startSpeechRef = useRef(null);
  useEffect(() => () => window.clearTimeout(startSpeechRef.current), []);

  useEffect(() => {
    if (localClock) return;
    let cancelled = false;
    (async () => {
      try {
        const byKey = await resolvedKotcAnnouncements(sessionId);
        if (!cancelled) setAnnouncementByKey(byKey);
      } catch { /* defaults below remain authoritative if settings cannot be loaded */ }
    })();
    return () => { cancelled = true; };
  }, [sessionId, localClock]);

  const announcementText = (key, fallback) => {
    const item = announcementByKey?.[key];
    if (!item) return fallback;
    if (item.enabled === false) return '';
    return item.text || fallback;
  };

  const persistTimer = async (action, remaining = seconds) => {
    if (localClock || !sessionId || !roundId) return;
    try { await base44.functions.invoke('kotcTimer', { sessionId, roundId, action, remainingSeconds: Math.max(0, Math.ceil(Number(remaining)||0)) }); } catch { /* timer UI remains usable if persistence briefly fails */ }
  };

  const unlockAudio = async ({ test = false } = {}) => {
    if (!audioRef.current) audioRef.current = createAudioContext();
    if (audioRef.current?.state === 'suspended') await audioRef.current.resume();
    setAudioReady(true);
    if (test) {
      if(priorityOn()){
        const ticket=priority.begin();priority.cue('start',volume,()=>playSignal(audioRef.current,'start',volume));
        window.clearTimeout(startSpeechRef.current);startSpeechRef.current=window.setTimeout(()=>{if(!speak('5, 4, 3, 2, 1. Hand in your scores.',{onEnd:()=>priority.finish(ticket),onError:()=>priority.finish(ticket)}))priority.finish(ticket)},500);
      }else{playSignal(audioRef.current, 'start', Math.max(0.75, volume));window.setTimeout(() => speak('5, 4, 3, 2, 1. Hand in your scores.'), 500);}
      if ('vibrate' in navigator) navigator.vibrate(120);
    }
  };

  const requestWakeLock = async () => {
    try {
      if ('wakeLock' in navigator) wakeLockRef.current = await navigator.wakeLock.request('screen');
    } catch {
      // Wake lock is best-effort only.
    }
  };

  const announce = (text, signal = 'warning', options) => {
    if(priorityOn()&&(signal==='start'||signal==='end')){
      const ticket=priority.begin();priority.cue(signal,volume,()=>playSignal(audioRef.current,signal,volume));
      const started=Date.now(),duration=signal==='end'?3500:2500;
      const done=()=>priority.finish(ticket,Math.max(0,duration-(Date.now()-started)));
      if(!speak(text,{...options,onEnd:done,onError:done}))done();
    }else{playSignal(audioRef.current, signal, volume);speak(text, options);}
    if ('vibrate' in navigator) navigator.vibrate(signal === 'end' ? [250, 120, 250] : 120);
  };

  const startPhase = async (nextPhase, { unlock = true, announceStart = false, recordedStartAt = null } = {}) => {
    if (unlock && localClock) await unlockAudio().catch(() => {});
    else if (unlock) unlockAudio().catch(() => {});
    const duration = nextPhase === 'play' ? playSeconds : restSeconds;
    const now=Date.now();
    const recorded=nextPhase==='play'&&Number.isSafeInteger(recordedStartAt)&&recordedStartAt>0;
    const deadline=recorded ? recordedStartAt + duration*1000 : now+duration*1000;
    const remaining=recorded ? Math.max(0,Math.ceil((deadline-now)/1000)) : duration;
    const label = localClock ? (announceStart ? 'Starting round.' : '') : nextPhase === 'play'
      ? announcementText('round_start', 'Start round.')
      : announcementText('rest_start', 'Rest time.');

    // Fire the audible start cue before any best-effort wake-lock work so the
    // host hears the instruction at the same moment the sporting timer starts.
    if (remaining>0 && sharedStartCue && announceStart) {
      startSpeechRef.current = playSharedStartAnnouncement(audioRef.current, volume, speak);
    } else if(remaining>0||!recorded)announce(label, 'start');
    setPhase(nextPhase);
    setSeconds(remaining);
    setRunning(remaining>0||!recorded);
    if (localClock) setLocalStarted(true);
    deadlineRef.current = recorded ? deadline : Date.now() + duration * 1000;
    lastAnnouncedRef.current = new Set();
    requestWakeLock();
  };

  const reset = () => {
    window.clearTimeout(startSpeechRef.current);
    priority.release();
    persistTimer('reset', playSeconds);
    if (localClock) setLocalStarted(false);
    setRunning(false);
    setPhase('play');
    setSeconds(playSeconds);
    deadlineRef.current = null;
    lastAnnouncedRef.current = new Set();
    // Reset must leave the timer stopped at the full duration. Do not let the
    // one-shot sporting-round auto-start immediately fire again after reset.
    autoStartedKeyRef.current = autoStartKey;
    window.speechSynthesis?.cancel();
  };

  useEffect(() => {
    if (localClock || !sessionId || !roundId) { hydratedRef.current = true; setHydrated(true); return; }
    // A fresh sporting round was just started by this host. Do not make the visible
    // timer wait for a second server read before it can start; the explicit START ROUND
    // command is already the authority. Reopened/refresh sessions still hydrate normally.
    if (autoStart && String(autoStartKey) === String(roundId)) {
      hydratedRef.current = true;
      setHydrated(true);
      return;
    }
    let cancelled = false;
    hydratedRef.current = false;
    setHydrated(false);
    (async()=>{try{const res=await base44.functions.invoke('kotcTimer',{sessionId,roundId,action:'get'});if(cancelled)return;const s=res.data?.state;if(s){const remaining=Math.max(0,Number(s.remainingSeconds||0));setPhase('play');setSeconds(remaining);setRunning(!!s.running&&remaining>0);deadlineRef.current=s.running&&s.deadlineAt?Date.parse(s.deadlineAt):null;if(s.lastAction==='start'||s.lastAction==='resume'||s.lastAction==='pause'||s.lastAction==='finish')autoStartedKeyRef.current=autoStartKey;}}catch{}finally{if(!cancelled){hydratedRef.current=true;setHydrated(true);}}})()
    return()=>{cancelled=true;};
  },[sessionId,roundId,localClock]);

  useEffect(() => { window.speechSynthesis?.resume?.(); }, []);

  useEffect(() => {
    if (!autoStart || !enabled || disabled || !autoStartKey || !hydrated || !hydratedRef.current) return;
    if (autoStartedKeyRef.current === autoStartKey) return;
    autoStartedKeyRef.current = autoStartKey;
    if (!audioRef.current && window.__rallyhubAudioContext) {
      audioRef.current = window.__rallyhubAudioContext;
      setAudioReady(audioRef.current?.state === 'running');
    }
    startPhase('play', { unlock: false, announceStart: localClock, recordedStartAt: sharedStartCue ? recordedSharedStartAt : null });
    persistTimer('start', playSeconds);
    if (autoFullscreen) setFullscreen(true);
    onAutoStartHandled?.();
    // autoStartKey is the sporting round identity; one automatic timer start per round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, autoStartKey, enabled, disabled, hydrated, recordedSharedStartAt]);

  useEffect(() => {
    if (!running) return;
    const tick = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000));
      setSeconds(remaining);

      // KOTC hall audio is deliberately minimal: no 60/30/10 warnings and no
      // start/rest chatter. Every playing round ends with 5-4-3-2-1, then the
      // single instruction to hand in scores.
      if (phase === 'play' && remaining <= 5) {
        if(priorityOn()&&remaining>0&&(!lastAnnouncedRef.current.size||!priority.active)){priority.release();priority.begin();priority.cue('countdown',volume);}
        // A hidden or slow tab can jump from 6 to 4. Queue from five in order,
        // without cancelling pending speech, and leave the horn at zero.
        for(let count=5; count>=Math.max(1,remaining); count--){
          if(lastAnnouncedRef.current.has(count)) continue;
          lastAnnouncedRef.current.add(count);
          speak(String(count), {interrupt:false});
        }
      }
      if (remaining === 0) {
        setRunning(false);
        if (phase === 'play') {
          announce('Hand in your scores.', 'end', {interrupt:false});
        }
      }
    }, 250);
    return () => clearInterval(tick);
  }, [running, phase, volume, announcementByKey]);

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(document.fullscreenElement === timerRef.current);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => () => {
    wakeLockRef.current?.release?.();
    priority.release();
    window.speechSynthesis?.cancel();
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (fullscreen || document.fullscreenElement) {
        if (document.fullscreenElement) await document.exitFullscreen?.();
        setFullscreen(false);
        setFloating(false);
      } else if (timerRef.current?.requestFullscreen) {
        await timerRef.current.requestFullscreen();
        setFullscreen(true);
        setFloating(false);
      } else {
        setFullscreen(true);
        setFloating(false);
      }
    } catch {
      if (fullscreen) { setFullscreen(false); setFloating(false); }
      else { setFullscreen(true); setFloating(false); }
    }
  };

  const startDrag = event => {
    if (!floating || fullscreen) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = { startX: event.clientX, startY: event.clientY, x: position.x, y: position.y };
  };
  const moveDrag = event => {
    if (!dragRef.current || !floating || fullscreen) return;
    const nextX = Math.max(0, Math.min(window.innerWidth - 120, dragRef.current.x + event.clientX - dragRef.current.startX));
    const nextY = Math.max(0, Math.min(window.innerHeight - 100, dragRef.current.y + event.clientY - dragRef.current.startY));
    setPosition({ x: nextX, y: nextY });
  };
  const endDrag = () => { dragRef.current = null; };

  const adjustTime = delta => {
    const next = Math.max(1, Math.min(60, targetMinutes + delta));
    if (next === targetMinutes) return;
    const change = (next - targetMinutes) * 60;
    setAdjustedMinutes(next);
    if (running) {
      deadlineRef.current = Math.max(Date.now() + 1000, deadlineRef.current + change * 1000);
      setSeconds(Math.ceil((deadlineRef.current - Date.now()) / 1000));
    } else {
      setSeconds(seconds === 0 || seconds === playSeconds ? next * 60 : Math.max(1, seconds + change));
    }
    priority.release();
    lastAnnouncedRef.current = new Set();
  };
  const maxSeconds = phase === 'play' ? playSeconds : restSeconds;
  const pct = maxSeconds > 0 ? seconds / maxSeconds : 0;
  const isRest = phase === 'rest';
  const freshStart = localClock ? (!localStarted || seconds === 0) : seconds === maxSeconds;
  const fallbackFullscreen = fullscreen && document.fullscreenElement !== timerRef.current;

  if(slim)return <output role="timer" aria-label="Round time remaining" data-testid="kotc-timer-value" className="text-xl font-bold tabular-nums">{formatTime(seconds)}</output>;

  return (
    <div
      data-testid="kotc-timer"
      ref={timerRef}
      style={floating && !fullscreen ? { left: position.x, top: position.y, width: 'min(92vw, 360px)' } : undefined}
      className={cn(
        'glass rounded-2xl p-3 sm:p-4 space-y-3 border',
        isRest ? 'border-yellow-400/30' : 'border-primary/20',
        floating && !fullscreen && 'fixed z-[90] shadow-2xl bg-background/95 backdrop-blur-xl',
        fallbackFullscreen && 'fixed inset-0 z-[100] rounded-none bg-background flex flex-col justify-center p-6 sm:p-8',
        fullscreen && 'bg-background min-h-screen flex flex-col justify-center p-6 sm:p-10 space-y-8'
      )}
    >
      <div
        className={cn('flex items-center justify-between gap-2', floating && !fullscreen && 'cursor-move touch-none')}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className="min-w-0">
          <p className="text-[10px] sm:text-xs uppercase tracking-[0.25em] text-muted-foreground">{isRest ? 'Rest Time' : 'Play Time'}</p>
          {!floating && !fullscreen && <p className="text-xs text-muted-foreground">{shortPractice?`${playSeconds}-second practice timer`:`${targetMinutes} min round timer`}</p>}
        </div>
        <div className="flex gap-1.5 shrink-0">
          {floating && !fullscreen && <Move className="w-4 h-4 text-muted-foreground self-center mr-1" />}
          <Button variant="outline" size="icon" onClick={() => unlockAudio({ test: true })} disabled={disabled || !enabled} title="Test speaker and spoken announcement">
            {audioReady ? <Volume2 className="w-4 h-4 text-primary" /> : <VolumeX className="w-4 h-4" />}
          </Button>
          <Button variant="outline" size="icon" onClick={() => setFloating(value => !value)} title={floating ? 'Dock timer back in page' : 'Float and move timer'}>
            {floating ? <X className="w-4 h-4" /> : <Move className="w-4 h-4" />}
          </Button>
          <Button variant="outline" size="icon" onClick={toggleFullscreen} title={fullscreen ? 'Exit full screen timer' : 'Full screen timer'}>
            {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </Button>
        </div>
      </div>

      <div className={cn(
        'font-mono font-black text-center tracking-tight text-5xl sm:text-6xl leading-none',
        isRest ? 'text-yellow-400' : 'text-primary',
        floating && !fullscreen && 'text-5xl',
        fullscreen && 'text-[18vw] sm:text-[14vw]'
      )}>
        <span data-testid="kotc-timer-value">{formatTime(seconds)}</span>
      </div>

      {adjustable && <RoundMinuteButtons minutes={targetMinutes} onAdjust={adjustTime} disabled={disabled || !enabled}/>}
      <div className="h-2 bg-secondary rounded-full overflow-hidden">
        <div className={cn('h-full rounded-full transition-all duration-300', isRest ? 'bg-yellow-400' : 'bg-primary')} style={{ width: `${pct * 100}%` }} />
      </div>

      {!fullscreen && !floating && (
        <div className="rounded-xl bg-secondary/50 px-3 py-2">
          <p className="text-[10px] text-muted-foreground text-center">Cue and announcements play at full RallyHub volume using this device’s default voice. {priorityOn()?'Announcement Priority is on for this device (browser dependent).':'Set the actual hall loudness with the device media-volume buttons before play.'}</p>
        </div>
      )}

      <div className="flex gap-2">
        {running&&<Button data-testid="kotc-timer-pause" className="flex-1 bg-primary text-primary-foreground gap-2 h-11 sm:h-12" onClick={() => {priority.release();window.clearTimeout(startSpeechRef.current);persistTimer('pause',seconds);setRunning(false);deadlineRef.current=null;}} disabled={disabled || !enabled}><Pause className="w-4 h-4" /> Pause Timer</Button>}
        {!running&&(seconds>0||localClock)&&(freshStart&&renderFreshStart ? renderFreshStart(unlockAudio) : <Button data-testid="kotc-timer-start" className="flex-1 bg-primary text-primary-foreground gap-2 h-11 sm:h-12" onClick={() => {if(freshStart){startPhase('play');persistTimer('start',maxSeconds);}else{deadlineRef.current=Date.now()+seconds*1000;setRunning(true);persistTimer('resume',seconds);}}} disabled={disabled || !enabled}><Play className="w-4 h-4" /> {freshStart?'Start Timer':'Resume Timer'}</Button>)}
        <Button data-testid="kotc-timer-reset" variant="outline" onClick={reset} disabled={!!(renderFreshStart && localStarted)} className="gap-2 h-11 sm:h-12"><RotateCcw className="w-4 h-4" /> Reset</Button>
      </div>

      {preferFemaleEnglish&&femaleVoiceAvailable===false&&!floating&&!fullscreen&&<p className="text-xs text-muted-foreground">No female English voice detected on this device. Its available English voice will be used.</p>}
      {!audioReady && !floating && !fullscreen && (
        <p className="text-[11px] text-muted-foreground text-center">Tap the speaker once before play to enable sound. {localClock?'Start the timer when all courts are ready.':'The timer itself starts automatically when the sporting round starts.'}</p>
      )}
    </div>
  );
}
