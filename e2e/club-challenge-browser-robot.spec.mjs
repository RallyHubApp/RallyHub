import { test, expect } from '@playwright/test';

const APP_ID = process.env.VITE_BASE44_APP_ID || '6a01dc00702b7dd2a2978c28';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

function createClubChallengeModel() {
  const model = {
    user: { id:'e2e-admin', email:'admin@example.test', role:'admin', active_tenant_id:'tenant-clare-e2e', active_club_id:'club-clare-e2e' },
    club: { id:'club-clare-e2e', name:'Clare Pickleball Club', logo_url:'', primary_colour:'#2563eb', secondary_colour:'#facc15' },
    tournament: { id:'e2e-club-challenge-tournament', status:'Draft', start_date:new Date().toISOString().slice(0,10), tenant_id:'tenant-clare-e2e', host_club_id:'club-clare-e2e', format:'Club Challenge', inter_club:true },
    event: null,
    participants: [],
    matches: [],
    votes: [],
    calls: [],
    entityWrites: [],
    rateLimitFailures: {},
    nextId: 1,
  };

  const id = prefix => `${prefix}-${String(model.nextId++).padStart(4,'0')}`;
  const now = () => new Date().toISOString();

  model.entityList = entity => {
    if (entity === 'Club') return [model.club];
    if (entity === 'ClubChallengeEvent') return model.event ? [model.event] : [];
    if (entity === 'ClubChallengeParticipant') return [...model.participants].sort((a,b)=>Number(a.event_rank||0)-Number(b.event_rank||0));
    if (entity === 'ClubChallengeMatch') return [...model.matches].sort((a,b)=>Number(a.round_number)-Number(b.round_number)||Number(a.court_number)-Number(b.court_number));
    if (entity === 'ClubChallengeVote') return [...model.votes];
    if (entity === 'Tournament') return [model.tournament];
    return [];
  };

  model.createEntity = (entity, body) => {
    model.entityWrites.push({ op:'create', entity, body });
    if (entity === 'ClubChallengeEvent') {
      model.event = { id:'cc-event-e2e', ...body, timer_revision:Number(body.timer_revision||0), timer_state_json:body.timer_state_json||'' };
      return model.event;
    }
    const record = { id:id(entity.toLowerCase()), ...body };
    if (entity === 'ClubChallengeParticipant') model.participants.push(record);
    if (entity === 'ClubChallengeMatch') model.matches.push(record);
    if (entity === 'ClubChallengeVote') model.votes.push(record);
    return record;
  };

  model.updateEntity = (entity, recordId, body) => {
    model.entityWrites.push({ op:'update', entity, recordId, body });
    if (entity === 'ClubChallengeEvent' && model.event?.id === recordId) return Object.assign(model.event, body);
    if (entity === 'Tournament') return Object.assign(model.tournament, body);
    const list = entity === 'ClubChallengeParticipant' ? model.participants : entity === 'ClubChallengeMatch' ? model.matches : entity === 'ClubChallengeVote' ? model.votes : [];
    const rec = list.find(x=>x.id===recordId); if (rec) Object.assign(rec, body); return rec || {};
  };

  model.handleFunction = async (name, body) => {
    model.calls.push({ name, body, at:Date.now() });

    if (name === 'loadClubChallengePracticeRoster') {
      await sleep(220);
      model.participants = [];
      model.matches = [];
      for (let i=1;i<=16;i++) {
        model.participants.push({ id:`cc-a-${i}`, tenant_id:model.event.tenant_id, challenge_event_id:model.event.id, tournament_id:model.event.tournament_id, side:'club_a', display_name:`Club A Test ${String(i).padStart(2,'0')}`, event_rank:i, gender:i%2?'Male':'Female', status:'active', available_from_round:1, unique_identity_key:`gate3-club-a-${i}`, guest_access_token:`A${String(i).padStart(7,'0')}` });
        model.participants.push({ id:`cc-b-${i}`, tenant_id:model.event.tenant_id, challenge_event_id:model.event.id, tournament_id:model.event.tournament_id, side:'club_b', display_name:`Club B Test ${String(i).padStart(2,'0')}`, event_rank:i, gender:i%2?'Male':'Female', status:'active', available_from_round:1, unique_identity_key:`gate3-club-b-${i}`, guest_access_token:`B${String(i).padStart(7,'0')}` });
      }
      Object.assign(model.event,{status:'draft',fairness_json:'',current_round:0,event_pack_stale:true,draw_approved_at:null,draw_approved_by:null});
      return { success:true, player_count:32 };
    }

    if (name === 'manageClubChallengeParticipant') {
      await sleep(320);
      if (body.action === 'organise_teams') {
        const groups=[['pool',body.poolParticipantIds||[]],['club_a',body.clubAParticipantIds||[]],['club_b',body.clubBParticipantIds||[]]];
        let changed=0;
        for(const [side,ids] of groups){ids.forEach((pid,index)=>{const p=model.participants.find(x=>x.id===pid);if(p){if(p.side!==side||Number(p.event_rank)!==index+1)changed++;p.side=side;p.event_rank=index+1;}});}
        const savedAt=now();Object.assign(model.event,{club_a_name:body.clubAName||model.event.club_a_name,club_b_name:body.clubBName||model.event.club_b_name,club_a_roster_saved_at:savedAt,club_b_roster_saved_at:savedAt,fairness_json:'',status:model.event.status==='draw_generated'?'draft':model.event.status,event_pack_stale:true});
        return { success:true, event:model.event, poolCount:(body.poolParticipantIds||[]).length, clubACount:(body.clubAParticipantIds||[]).length, clubBCount:(body.clubBParticipantIds||[]).length, changed };
      }
      if (body.action === 'reorder') {
        body.orderedParticipantIds.forEach((pid,index)=>{const p=model.participants.find(x=>x.id===pid);if(p)p.event_rank=index+1;});
        Object.assign(model.event,{fairness_json:'',status:model.event.status==='draw_generated'?'draft':model.event.status,event_pack_stale:true});
        return { success:true, changed:2 };
      }
      if (body.action === 'add_manual') {
        const sidePlayers=model.participants.filter(p=>p.side===body.side);
        const p={id:id('cc-player'),tenant_id:model.event.tenant_id,challenge_event_id:model.event.id,tournament_id:model.event.tournament_id,side:body.side,display_name:body.displayName,event_rank:sidePlayers.length+1,status:'active',available_from_round:1,unique_identity_key:`manual-${id('key')}`};
        model.participants.push(p); return {success:true,participant:p};
      }
      if (body.action === 'replacement_candidates') return { success:true, candidates:[] };
      if (body.action === 'replace') {
        const outgoing=model.participants.find(p=>p.id===body.outgoingParticipantId);if(!outgoing)return {error:'Outgoing participant is required.'};
        const incoming={id:id('cc-replacement'),tenant_id:model.event.tenant_id,challenge_event_id:model.event.id,tournament_id:model.event.tournament_id,side:outgoing.side,display_name:body.incomingName,event_rank:outgoing.event_rank,gender:body.incomingGender||outgoing.gender,status:'active',available_from_round:Number(model.event.current_round||1),replacement_for_participant_id:outgoing.id,replacement_effective_round:Number(model.event.current_round||1),unique_identity_key:`replacement-${id('key')}`};
        model.participants.push(incoming);Object.assign(outgoing,{status:body.withdrawalStatus==='injured'?'injured':'withdrawn',replaced_by_participant_id:incoming.id});
        const terminal=new Set(['completed','draw','retired','forfeit','abandoned','not_played']);let affected=0;
        model.matches.forEach(m=>{if(Number(m.round_number)<Number(model.event.current_round||1)||terminal.has(m.status))return;const side=outgoing.side==='club_a'?'club_a':'club_b';const idsKey=`${side}_participant_ids`,namesKey=`${side}_names`;const index=(m[idsKey]||[]).indexOf(outgoing.id);if(index<0)return;const ids=[...(m[idsKey]||[])],names=[...(m[namesKey]||[])];ids[index]=incoming.id;names[index]=incoming.display_name;Object.assign(m,{[idsKey]:ids,[namesKey]:names,revision:Number(m.revision||0)+1});affected++;});
        model.event.event_pack_stale=true;return {success:true,outgoingName:outgoing.display_name,incomingName:incoming.display_name,effectiveRound:Number(model.event.current_round||1),affected};
      }
      if (body.action === 'continue_short') return { success:true, outgoingName:'Test Player', effectiveRound:Number(model.event.current_round||1), affected:1 };
      if (body.action === 'late_arrival') return { success:true, participantName:model.participants.find(p=>p.id===body.participantId)?.display_name||'Player', fromRound:Number(body.fromRound||model.event.current_round||1) };
      return { success:true };
    }

    if (name === 'replaceClubChallengeDraw') {
      await sleep(520);
      model.matches = body.fixtures.map((m,index)=>({ ...m, id:`cc-match-${String(index+1).padStart(3,'0')}`, status:'scheduled', winner:'none', revision:0, correction_count:0, is_showcase:false }));
      Object.assign(model.event,{status:'draw_generated',fairness_json:JSON.stringify(body.fairness),current_round:0,event_pack_stale:true});
      return { success:true, event:model.event, match_count:model.matches.length, round_count:new Set(model.matches.map(m=>m.round_number)).size };
    }

    if (name === 'manageClubChallengeEvent') {
      await sleep(520);
      if (body.action === 'approve_draw') {
        const next=Number(model.event.draw_version||0)+1;
        Object.assign(model.event,{status:'draw_approved',draw_version:next,draw_approved_at:now(),draw_approved_by:model.user.id,event_pack_stale:false,event_pack_version:next,event_pack_generated_at:now()});
      } else if (body.action === 'start') {
        const initialTimer={phase:'ready',running:false,remaining_seconds:Number(model.event.play_minutes||10)*60,started_at:null,round:1};
        Object.assign(model.event,{status:'in_progress',current_round:1,actual_started_at:now(),timer_state_json:JSON.stringify(initialTimer),timer_revision:Number(model.event.timer_revision||0)+1}); model.tournament.status='In Progress';
      } else if (body.action === 'set_round_label') {
        let labels={};try{labels=model.event.round_labels_json?JSON.parse(model.event.round_labels_json):{};}catch{}
        if(body.label)labels[String(body.round)]=body.label;else delete labels[String(body.round)];model.event.round_labels_json=JSON.stringify(labels);
      } else if (body.action === 'archive') model.event.status='archived';
      else if (body.action === 'reopen') model.event.status='completed';
      return { success:true, event:model.event };
    }

    if (name === 'updateClubChallengeTimer') {
      await sleep(480);
      const current = (()=>{try{return model.event.timer_state_json?JSON.parse(model.event.timer_state_json):{};}catch{return {};}})();
      if (Number(body.expectedRevision||0)!==Number(model.event.timer_revision||0)) return { conflict:true, error:'Timer revision conflict' };
      let next=current;
      if (body.action === 'start') {
        const seconds = body.phase === 'changeover' ? Number(model.event.changeover_minutes||2)*60 : body.phase === 'break' ? Number(model.event.break_minutes||20)*60 : Number(current.remaining_seconds||0)>0&&['ready','play'].includes(current.phase)&&!current.running?Number(current.remaining_seconds):Number(model.event.play_minutes||10)*60;
        next={phase:body.phase||'play',running:true,remaining_seconds:seconds,started_at:now(),round:Number(model.event.current_round||1)};
      } else if (body.action === 'pause') {
        next={...current,running:false,started_at:null};
      } else if (body.action === 'resume') {
        next={...current,running:true,started_at:now()};
      } else if (body.action === 'reset') {
        next={phase:'ready',running:false,remaining_seconds:Number(model.event.play_minutes||10)*60,started_at:null,round:Number(model.event.current_round||1)};
      } else if (body.action === 'set_round_minutes') {
        next={phase:'ready',running:false,remaining_seconds:Number(body.minutes)*60,started_at:null,round:Number(model.event.current_round||1)};
      } else if (body.action === 'add_minute') {
        next={...current,remaining_seconds:Number(current.remaining_seconds||0)+60};
      } else if (body.action === 'adjust_break') {
        next={...current,remaining_seconds:Math.max(0,Number(current.remaining_seconds||0)+Number(body.minutes||0)*60)};
      }
      model.event.timer_revision=Number(model.event.timer_revision||0)+1;
      model.event.timer_state_json=JSON.stringify(next);
      return { success:true, event:model.event, state:next, server_now:now() };
    }

    if (name === 'updateClubChallengeRound') {
      await sleep(260);
      const round=Number(body.nextRound);const nextTimer={phase:'ready',running:false,remaining_seconds:Number(model.event.play_minutes||10)*60,started_at:null,round};
      Object.assign(model.event,{current_round:round,status:'in_progress',timer_state_json:JSON.stringify(nextTimer),timer_revision:Number(model.event.timer_revision||0)+1});
      return {success:true,event:model.event,timer_state:nextTimer,timer_revision:model.event.timer_revision};
    }

    if (name === 'updateClubChallengeSchedule') {
      await sleep(420);
      for(const c of body.changes||[]){const m=model.matches.find(x=>x.id===c.id);if(m)Object.assign(m,{round_number:Number(c.newRound),court_number:Number(c.newCourt),revision:Number(m.revision||0)+1});}
      for(const matchId of body.dropIds||[]){const m=model.matches.find(x=>x.id===matchId);if(m)Object.assign(m,{status:'not_played',winner:'none',revision:Number(m.revision||0)+1});}
      Object.assign(model.event,{courts:Number(body.courts),available_minutes:Number(body.availableMinutes),event_pack_stale:true});
      return {success:true,event:model.event,changed:(body.changes||[]).length,dropped:(body.dropIds||[]).length,alreadyApplied:false};
    }

    if (name === 'saveClubChallengeScore') {
      await sleep(260);
      const match=model.matches.find(m=>m.id===body.matchId); if(!match)return {error:'Match not found'};
      if(Number(body.expectedRevision||0)!==Number(match.revision||0))return {conflict:true,error:'Revision conflict',match};
      const a=Number(body.scoreA),b=Number(body.scoreB);Object.assign(match,{score_a:a,score_b:b,winner:a===b?'draw':a>b?'club_a':'club_b',status:a===b?'draw':'completed',revision:Number(match.revision||0)+1,scored_by_user_id:model.user.id,scored_at:now()});
      return {success:true,match};
    }

    if (name === 'populateClubChallengePracticeScenario') {
      await sleep(650);
      const normal=model.matches.filter(m=>!m.is_showcase).sort((a,b)=>a.round_number-b.round_number||a.court_number-b.court_number);
      normal.forEach((m,i)=>Object.assign(m,{status:'completed',score_a:i%2===0?11:8,score_b:i%2===0?8:11,winner:i%2===0?'club_a':'club_b',revision:Number(m.revision||0)+1,scored_by_user_id:model.user.id,scored_at:now()}));
      if(model.event.showcase_enabled){const a=model.participants.filter(p=>p.side==='club_a'),b=model.participants.filter(p=>p.side==='club_b');model.matches.push({id:'cc-showcase',tenant_id:model.event.tenant_id,challenge_event_id:model.event.id,tournament_id:model.event.tournament_id,draw_version:model.event.draw_version,round_number:13,court_number:1,match_number:49,club_a_participant_ids:[a[0].id,a[1].id],club_b_participant_ids:[b[0].id,b[1].id],club_a_names:[a[0].display_name,a[1].display_name],club_b_names:[b[0].display_name,b[1].display_name],status:'completed',score_a:15,score_b:13,winner:'club_a',revision:1,correction_count:0,is_showcase:true,scored_by_user_id:model.user.id,scored_at:now()});}
      const winner=model.participants[0];model.votes=model.participants.filter(p=>p.id!==winner.id).slice(0,8).map((p,i)=>({id:`vote-${i+1}`,tenant_id:model.event.tenant_id,challenge_event_id:model.event.id,voter_identity_key:`practice:${p.id}`,voter_participant_id:p.id,nominee_participant_id:winner.id,access_route:'guest',cast_at:now(),valid:true}));
      const maxRound=Math.max(...normal.map(m=>Number(m.round_number||0)));Object.assign(model.event,{status:'completed',current_round:maxRound,finalised_at:now(),showcase_resolution_method:'showcase_final',showcase_resolved_winner:'club_a',pot_status:'revealed',pot_winner_participant_ids:[winner.id],pot_revealed_at:now(),timer_state_json:JSON.stringify({phase:'play',running:false,remaining_seconds:0,started_at:null,round:maxRound}),timer_revision:Number(model.event.timer_revision||0)+1});model.tournament.status='Completed';
      return {success:true,normalMatches:normal.length,showcase:true,practiceVotes:model.votes.length,winner:'club_a'};
    }

    if (name === 'updateClubChallengePot') {
      await sleep(180); if(body.action==='open')model.event.pot_status='open';if(body.action==='close')model.event.pot_status='closed';return {success:true,event:model.event};
    }
    if (name === 'castClubChallengePotVote') {
      await sleep(180); if(body.voterParticipantId===body.nomineeParticipantId)return {error:'Players cannot vote for themselves.'};if(model.votes.some(v=>v.voter_participant_id===body.voterParticipantId&&v.valid!==false))return {error:'This player has already voted.'};const v={id:id('vote'),tenant_id:model.event.tenant_id,challenge_event_id:model.event.id,voter_identity_key:`participant:${body.voterParticipantId}`,voter_participant_id:body.voterParticipantId,nominee_participant_id:body.nomineeParticipantId,access_route:'logged_in',cast_at:now(),valid:true};model.votes.push(v);return {success:true,vote:v};
    }

    if (name === 'manageClubChallengePublicLinks') {
      return {success:true,displayToken:'e2e-display-token',votingToken:'e2e-vote-token',voterCodes:model.participants.map(p=>({participantId:p.id,displayName:p.display_name,code:p.guest_access_token||'TESTCODE'}))};
    }

    return { success:true };
  };

  return model;
}

async function installClubChallengeBackend(page, model) {
  await page.route('**/api/apps/**', async route => {
    const req=route.request(), url=new URL(req.url()), path=url.pathname;
    if(path.includes('/analytics/'))return json(route,{});
    if(path.endsWith('/entities/User/me'))return json(route,model.user);
    const fnMarker=`/api/apps/${APP_ID}/functions/`;
    const fnIndex=path.indexOf(fnMarker);
    if(fnIndex>=0){const name=decodeURIComponent(path.slice(fnIndex+fnMarker.length).split('/')[0]);let body={};try{body=req.postDataJSON()||{};}catch{}const remaining=Number(model.rateLimitFailures?.[name]||0);if(remaining>0){model.rateLimitFailures[name]=remaining-1;model.calls.push({name,body,at:Date.now(),rateLimited:true});return json(route,{error:'Burst rate limit exceeded'},429);}return json(route,await model.handleFunction(name,body));}
    const entityMarker=`/api/apps/${APP_ID}/entities/`;
    const entityIndex=path.indexOf(entityMarker);
    if(entityIndex>=0){const rest=path.slice(entityIndex+entityMarker.length);const [entity,recordId]=rest.split('/').map(decodeURIComponent);let body={};try{body=req.postDataJSON()||{};}catch{}
      if(req.method()==='GET')return json(route,model.entityList(entity));
      if(req.method()==='POST')return json(route,model.createEntity(entity,body));
      if(['PUT','PATCH'].includes(req.method()))return json(route,model.updateEntity(entity,recordId,body));
      if(req.method()==='DELETE')return json(route,{});
    }
    return json(route,{});
  });
}

async function installHallDeviceMocks(page){
  await page.addInitScript(()=>{
    window.__ccDevice={audioSignals:0,speech:[],wakeRequests:0,wakeReleases:0,vibrations:0};
    class FakeParam{setValueAtTime(){} exponentialRampToValueAtTime(){}}
    class FakeOsc{constructor(){this.frequency=new FakeParam();this.type='square';}connect(){}start(){window.__ccDevice.audioSignals++;}stop(){}}
    class FakeGain{constructor(){this.gain=new FakeParam();}connect(){}}
    class FakeAudioContext{constructor(){this.state='suspended';this.currentTime=0;this.destination={};}createOscillator(){return new FakeOsc();}createGain(){return new FakeGain();}async resume(){this.state='running';}}
    Object.defineProperty(window,'AudioContext',{configurable:true,writable:true,value:FakeAudioContext});Object.defineProperty(window,'webkitAudioContext',{configurable:true,writable:true,value:FakeAudioContext});
    Object.defineProperty(window,'SpeechSynthesisUtterance',{configurable:true,writable:true,value:class{constructor(text){this.text=text;this.volume=1;this.lang='';this.rate=1;this.pitch=1;this.voice=null;}}});
    Object.defineProperty(window,'speechSynthesis',{configurable:true,writable:true,value:{getVoices:()=>[{name:'Moira',lang:'en-IE'}],cancel(){},resume(){},speak(u){window.__ccDevice.speech.push({text:u.text,volume:u.volume,lang:u.lang});},addEventListener(){},removeEventListener(){}}});
    Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async()=>{window.__ccDevice.wakeRequests++;return{release:async()=>{window.__ccDevice.wakeReleases++;}};}}});
    Object.defineProperty(navigator,'vibrate',{configurable:true,value:()=>{window.__ccDevice.vibrations++;return true;}});
  });
}

function metric(report,name,value,max){report[name]=value;report[`${name}_target_ms`]=max;}
async function expectNoHorizontalOverflow(page){const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);expect(overflow,'mobile page should not require horizontal body scrolling').toBeLessThanOrEqual(1);}

test.use({ viewport:{width:390,height:844} });

test('Interclub uneven rosters: host can save one side ranking before opponent roster is complete',async({page})=>{
  const model=createClubChallengeModel();
  await installHallDeviceMocks(page);
  await installClubChallengeBackend(page,model);
  page.on('dialog',d=>d.accept());
  await page.goto('/e2e/clubChallengeHarness.html');
  await expect(page.getByTestId('cc-root')).toBeVisible();

  await page.getByTestId('cc-save-setup').click();
  await expect(page.getByTestId('cc-load-practice')).toBeVisible({timeout:1800});
  await page.getByTestId('cc-load-practice').click();
  await expect(page.getByText('Club A Test 01')).toBeVisible({timeout:1800});

  model.participants = model.participants.filter(p => p.side !== 'club_b' || Number(p.event_rank) <= 9);
  model.participants.push(
    { id:'cc-a-17', tenant_id:model.event.tenant_id, challenge_event_id:model.event.id, tournament_id:model.event.tournament_id, side:'club_a', display_name:'Clare Extra 17', event_rank:17, gender:'Female', status:'active', available_from_round:1, roster_role:'rotation', unique_identity_key:'uneven-a-17' },
    { id:'cc-a-18', tenant_id:model.event.tenant_id, challenge_event_id:model.event.id, tournament_id:model.event.tournament_id, side:'club_a', display_name:'Caroline McDonnell', event_rank:18, gender:'Female', status:'active', available_from_round:1, roster_role:'rotation', unique_identity_key:'uneven-a-18' },
  );

  await page.reload();
  await expect(page.getByTestId('cc-root')).toBeVisible();
  await page.getByTestId('cc-tab-teams').click();
  await expect(page.getByText('Caroline McDonnell')).toBeVisible({timeout:1800});
  await expect(page.getByText('A: 18 rotation · 0 reserve')).toBeVisible();
  await expect(page.getByText('B: 9 rotation · 0 reserve')).toBeVisible();

  const drag=page.getByTestId('cc-team-drag-cc-a-18');
  await drag.focus();
  await drag.press('Space');
  await drag.press('ArrowUp');
  await drag.press('Space');
  await expect(page.getByTestId('cc-save-team-builder')).toBeEnabled();

  const organiseBefore=model.calls.filter(c=>c.name==='manageClubChallengeParticipant'&&c.body.action==='organise_teams').length;
  await page.getByTestId('cc-save-team-builder').click();
  await expect(page.getByTestId('cc-team-builder-status')).toContainText('Teams saved',{timeout:1800});
  const saveCall=model.calls.filter(c=>c.name==='manageClubChallengeParticipant'&&c.body.action==='organise_teams').at(-1);
  expect(model.calls.filter(c=>c.name==='manageClubChallengeParticipant'&&c.body.action==='organise_teams').length-organiseBefore).toBe(1);
  expect(saveCall.body.clubAParticipantIds).toHaveLength(18);
  expect(saveCall.body.clubBParticipantIds).toHaveLength(9);
  expect(model.participants.find(p=>p.id==='cc-a-18')?.event_rank).toBe(17);
  await expect(page.getByTestId('cc-generate-draw')).toBeDisabled();
});

test('Club Challenge mobile host robot: setup → practice → draw → live → full result',async({page},testInfo)=>{
  const model=createClubChallengeModel();const report={};await installHallDeviceMocks(page);await installClubChallengeBackend(page,model);page.on('dialog',d=>d.accept());
  await page.goto('/e2e/clubChallengeHarness.html');
  await expect(page.getByTestId('cc-root')).toBeVisible();
  await expect(page.getByText('Estimated event duration')).toBeVisible();
  await expect(page.getByText('2h 44m')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  const lateStartClock=new Date(Date.now()-90*60000);const lateStartHHMM=`${String(lateStartClock.getHours()).padStart(2,'0')}:${String(lateStartClock.getMinutes()).padStart(2,'0')}`;await page.getByTestId('cc-scheduled-start-time').fill(lateStartHHMM);

  let started=Date.now();await page.getByTestId('cc-save-setup').click();await expect(page.getByTestId('cc-load-practice')).toBeVisible({timeout:1800});metric(report,'setup_to_teams_ms',Date.now()-started,1500);
  expect(model.event?.status).toBe('draft');

  started=Date.now();await page.getByTestId('cc-load-practice').click();await expect(page.getByText('Club A Test 01')).toBeVisible({timeout:1800});metric(report,'practice_roster_ms',Date.now()-started,1500);expect(model.participants.length).toBe(32);
  await expect(page.getByText('12').first()).toBeVisible();await expectNoHorizontalOverflow(page);

  await expect(page.getByText('Build the two teams')).toBeVisible();await expect(page.getByText('Unassigned Player Pool',{exact:true})).toBeHidden();await page.getByRole('button',{name:/^Unassigned Pool/}).click();await expect(page.getByText('Unassigned Player Pool',{exact:true})).toBeVisible();report.unassigned_pool_on_demand=true;
  const organiseBefore=model.calls.filter(c=>c.name==='manageClubChallengeParticipant'&&c.body.action==='organise_teams').length;
  await page.getByTestId('cc-team-name-club_a').fill('Clare Blue');await page.getByTestId('cc-team-name-club_b').fill('Clare Gold');
  const drag=page.getByTestId('cc-team-drag-cc-a-2');await drag.focus();await drag.press('Space');await drag.press('ArrowUp');await drag.press('Space');
  started=Date.now();await page.getByTestId('cc-save-team-builder').click();await expect(page.getByText('Saving teams and rankings… one command sent')).toBeVisible({timeout:300});metric(report,'team_builder_ack_ms',Date.now()-started,350);await expect(page.getByTestId('cc-team-builder-status')).toContainText('Teams saved',{timeout:1800});
  expect(model.calls.filter(c=>c.name==='manageClubChallengeParticipant'&&c.body.action==='organise_teams').length-organiseBefore).toBe(1);expect(model.participants.find(p=>p.id==='cc-a-2')?.event_rank).toBe(1);expect(model.event.club_a_name).toBe('Clare Blue');expect(model.event.club_b_name).toBe('Clare Gold');report.team_builder_browser_calls=1;report.drag_ranking_saved=true;

  const drawBefore=model.calls.filter(c=>c.name==='replaceClubChallengeDraw').length;
  started=Date.now();await page.getByTestId('cc-generate-draw').click();await expect(page.getByText('Generating draw and fairness report… one command sent')).toBeVisible({timeout:300});metric(report,'draw_ack_ms',Date.now()-started,600);await expect(page.getByText('Fairness checks passed')).toBeVisible({timeout:2200});metric(report,'draw_to_review_ms',Date.now()-started,1800);expect(model.matches.filter(m=>!m.is_showcase).length).toBe(48);expect(new Set(model.matches.map(m=>m.round_number)).size).toBe(12);expect(model.calls.filter(c=>c.name==='replaceClubChallengeDraw').length-drawBefore).toBe(1);report.draw_browser_calls=1;

  const approveBefore=model.calls.filter(c=>c.name==='manageClubChallengeEvent'&&c.body.action==='approve_draw').length;
  started=Date.now();await page.getByTestId('cc-approve-draw').evaluate(el=>{el.click();el.click();});await expect(page.getByText('Approving and locking draw… command sent')).toBeVisible({timeout:300});metric(report,'approve_ack_ms',Date.now()-started,250);await expect(page.getByTestId('cc-prestart-sound-check')).toBeVisible({timeout:1800});expect(model.calls.filter(c=>c.name==='manageClubChallengeEvent'&&c.body.action==='approve_draw').length-approveBefore).toBe(1);report.approve_double_tap_calls=1;

  const fnBeforeSound=model.calls.length;await page.getByTestId('cc-prestart-sound-check').click();await expect(page.getByTestId('cc-prestart-sound-check')).toContainText('Test Sound Again ✓',{timeout:800});await expect.poll(async()=>await page.evaluate(()=>window.__ccDevice.speech.length)).toBeGreaterThan(0);expect(await page.evaluate(()=>window.__rallyhubAudioContext?.state)).toBe('running');const soundCalls=model.calls.slice(fnBeforeSound).map(c=>c.name);expect(soundCalls.filter(n=>n==='generateHallSpeech').length).toBeLessThanOrEqual(1);report.sound_check_base44_calls=soundCalls.filter(n=>n==='generateHallSpeech').length;report.local_audio_unlocked=true;

  const startBefore=model.calls.filter(c=>c.name==='manageClubChallengeEvent'&&c.body.action==='start').length;
  started=Date.now();await page.getByTestId('cc-start-event').evaluate(el=>{el.click();el.click();});await expect(page.getByText('Starting Interclub Challenge… command sent')).toBeVisible({timeout:300});metric(report,'event_start_ack_ms',Date.now()-started,250);await expect(page.getByText('Round at a Glance')).toBeVisible({timeout:2000});metric(report,'event_start_to_live_ms',Date.now()-started,1800);expect(model.calls.filter(c=>c.name==='manageClubChallengeEvent'&&c.body.action==='start').length-startBefore).toBe(1);report.start_double_tap_calls=1;
  await expect(page.getByText('Resting this round')).toBeVisible();await expect(page.getByText('Up next · Round 2')).toBeVisible();await expect(page.getByText('scores saved')).toBeVisible();await expect(page.getByText('ready',{exact:true})).toBeVisible();await expect(page.getByText('10:00').first()).toBeVisible();await expect(page.getByRole('button',{name:'Changeover',exact:true})).toBeDisabled();await expect(page.getByText('Finish-on-Time Guide')).toBeVisible();await expect(page.getByText('RECOVERY NEEDED')).toBeVisible();await expectNoHorizontalOverflow(page);report.initial_timer_ready=true;report.finish_on_time_recovery_visible=true;
  const hostBar=page.getByTestId('cc-sticky-host-bar');await expect(hostBar).toBeVisible();await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await expect(hostBar).toHaveAttribute('data-pinned','true',{timeout:1000});const hostBarTop=await hostBar.evaluate(el=>Math.round(el.getBoundingClientRect().top));expect(hostBarTop).toBeGreaterThanOrEqual(60);expect(hostBarTop).toBeLessThanOrEqual(80);report.host_bar_pinned=true;await page.evaluate(()=>window.scrollTo(0,0));

  const timerBefore=model.calls.filter(c=>c.name==='updateClubChallengeTimer'&&c.body.action==='start').length;
  started=Date.now();await page.getByTestId('cc-timer-start-play').evaluate(el=>{el.click();el.click();});await expect(page.getByText('Starting play… command sent')).toBeVisible({timeout:300});metric(report,'timer_start_ack_ms',Date.now()-started,250);await expect(page.getByTestId('cc-timer-pause')).toBeEnabled({timeout:1800});expect(model.calls.filter(c=>c.name==='updateClubChallengeTimer'&&c.body.action==='start').length-timerBefore).toBe(1);const device=await page.evaluate(()=>window.__ccDevice);expect(device.wakeRequests).toBeGreaterThan(0);expect(device.speech.some(x=>x.text==='Round 1. Round 1 starting now.')).toBe(true);expect(device.speech.some(x=>/Round 1 starting now\. Round 1 starting now\./i.test(x.text))).toBe(false);expect(device.speech.some(x=>/One minute remaining|Thirty seconds|Ten seconds/i.test(x.text))).toBe(false);report.timer_double_tap_calls=1;report.start_announcement_full=true;report.legacy_warnings_removed=true;
  await page.getByRole('button',{name:'Audio ON',exact:true}).click();await expect(page.getByRole('button',{name:'Audio OFF',exact:true})).toBeVisible();expect(await page.evaluate(()=>localStorage.getItem('cc-audio-muted'))).toBe('true');await page.getByRole('button',{name:'Audio OFF',exact:true}).click();await expect(page.getByRole('button',{name:'Audio ON',exact:true})).toBeVisible();report.audio_toggle_persistent=true;

  expect(await page.getByTestId('cc-score-r1-c1-a').getAttribute('maxlength')).toBe('2');await page.getByTestId('cc-score-r1-c1-a').fill('11');await page.getByTestId('cc-score-r1-c1-b').fill('8');model.rateLimitFailures.saveClubChallengeScore=1;started=Date.now();await page.getByTestId('cc-save-score-r1-c1').click();await expect(page.getByTestId('cc-score-card-r1-c1')).toContainText('Saved ·',{timeout:2200});metric(report,'single_score_save_with_rate_limit_retry_ms',Date.now()-started,2000);expect(model.calls.filter(c=>c.name==='saveClubChallengeScore'&&c.rateLimited).length).toBe(1);expect(model.calls.filter(c=>c.name==='saveClubChallengeScore'&&!c.rateLimited).length).toBe(1);report.base44_429_retry_recovered=true;

  const savedR1C1=model.matches.find(m=>m.round_number===1&&m.court_number===1);const outgoingName=savedR1C1.club_a_names[0];const historicalNames=[...savedR1C1.club_a_names];
  await page.getByRole('button',{name:'Reserve / Player Change',exact:true}).click();await expect(page.getByText('Player Changes & Reserves',{exact:true})).toBeVisible();await page.getByTestId('cc-replacement-outgoing').click();await page.getByRole('option',{name:new RegExp(`^${outgoingName.replace(/[.*+?^${}()|[\\]\\]/g,'\\$&')} ·`)}).click();await page.getByTestId('cc-replacement-name').fill('Replacement Test');
  const replaceBefore=model.calls.filter(c=>c.name==='manageClubChallengeParticipant'&&c.body.action==='replace').length;started=Date.now();await page.getByTestId('cc-replace-player').click();await expect(page.getByText(new RegExp(`^Replacing .* with Replacement Test from Round 1… command sent$`))).toBeVisible({timeout:300});metric(report,'replacement_ack_ms',Date.now()-started,350);await expect(page.getByTestId('cc-player-control-status')).toContainText('replaced by Replacement Test',{timeout:1800});expect(model.calls.filter(c=>c.name==='manageClubChallengeParticipant'&&c.body.action==='replace').length-replaceBefore).toBe(1);expect(savedR1C1.club_a_names).toEqual(historicalNames);expect(model.matches.some(m=>m.round_number>1&&(m.club_a_names||[]).includes('Replacement Test'))).toBe(true);report.replacement_future_only=true;

  model.event.timer_state_json=JSON.stringify({phase:'play',running:false,remaining_seconds:0,started_at:null,round:1});model.event.timer_revision=Number(model.event.timer_revision||0)+1;
  await page.reload();await expect(page.getByTestId('cc-root')).toBeVisible();await page.getByTestId('cc-tab-live').click();await expect(page.getByTestId('cc-sticky-host-bar').getByRole('button',{name:'Prepare Round 2 · 3 scores pending'})).toBeVisible({timeout:1800});
  started=Date.now();await page.getByTestId('cc-sticky-host-bar').getByRole('button',{name:'Prepare Round 2 · 3 scores pending'}).click();await expect(page.getByText('Preparing Round 2… command sent')).toBeVisible({timeout:300});metric(report,'round_advance_ack_ms',Date.now()-started,350);await expect(page.getByText('Round 2/12',{exact:true})).toBeVisible({timeout:1800});await expect(page.getByText('Earlier scores still to enter')).toBeVisible();expect(model.calls.filter(c=>c.name==='updateClubChallengeRound').at(-1)?.body.allowPendingScores).toBe(true);report.next_round_before_scores=true;
  for(const court of [2,3,4]){await page.getByTestId(`cc-score-r1-c${court}-a`).fill('11');await page.getByTestId(`cc-score-r1-c${court}-b`).fill('7');await page.getByTestId(`cc-save-score-r1-c${court}`).click();await expect(page.getByTestId(`cc-score-card-r1-c${court}`)).toBeHidden({timeout:1800});}
  await expect(page.getByText('Earlier scores still to enter')).toBeHidden({timeout:1800});await expect(page.getByText('ready',{exact:true})).toBeVisible();await expect(page.getByText('10:00').first()).toBeVisible();await expect(page.getByText('0/4').first()).toBeVisible();report.pending_scores_cleared_during_next_round=true;report.round_transition_timer_reset=true;

  await page.locator('#cc-court-time-controls > summary').click();await page.getByTestId('cc-courts-now').fill('3');await page.getByTestId('cc-minutes-remaining').fill('180');await page.getByTestId('cc-preview-schedule-change').click();await expect(page.getByText(/Proposed change:.*would be marked Not Played/)).toBeVisible();expect(model.event.courts).toBe(4);await page.getByRole('button',{name:'Cancel',exact:true}).click();await expect(page.getByText(/Preview cancelled/)).toBeVisible();expect(model.event.courts).toBe(4);report.schedule_preview_cancel_is_safe=true;await page.getByTestId('cc-preview-schedule-change').click();await expect(page.getByText(/Proposed change:/)).toBeVisible();const scheduleBefore=model.calls.filter(c=>c.name==='updateClubChallengeSchedule').length;started=Date.now();await page.getByTestId('cc-confirm-schedule-change').evaluate(el=>{el.click();el.click();});await expect(page.getByText('Applying court & time changes… command sent')).toBeVisible({timeout:300});report.schedule_change_ack_ms=Date.now()-started;await expect(page.getByTestId('cc-schedule-change-status')).toContainText('Schedule updated:',{timeout:1800});expect(model.calls.filter(c=>c.name==='updateClubChallengeSchedule').length-scheduleBefore).toBe(1);expect(model.event.courts).toBe(3);expect(model.event.event_pack_stale).toBe(true);report.schedule_change_double_tap_calls=1;

  await page.getByRole('button',{name:'Live Event View'}).evaluate(el=>el.click());await expect(page.getByText('On Court Now')).toBeVisible();await expect(page.getByText('Resting This Round')).toBeVisible();await expect(page.getByText('Up Next')).toBeVisible();await expect(page.getByRole('button',{name:'Exit Display'})).toBeVisible();report.internal_hall_display=true;await page.getByRole('button',{name:'Exit Display'}).evaluate(el=>el.click());await expect(page.getByTestId('cc-tab-simulator')).toBeVisible({timeout:1500});

  await page.getByTestId('cc-tab-simulator').click();await expect(page.getByTestId('cc-populate-full')).toBeVisible();
  const populateBefore=model.calls.filter(c=>c.name==='populateClubChallengePracticeScenario').length;started=Date.now();await page.getByTestId('cc-populate-full').click();await expect(page.getByText('Populating full TEST MODE event… one server command sent')).toBeVisible({timeout:300});metric(report,'full_test_ack_ms',Date.now()-started,250);await expect(page.getByText('Final Result',{exact:true}).first()).toBeVisible({timeout:2200});metric(report,'full_test_to_results_ms',Date.now()-started,2000);expect(model.calls.filter(c=>c.name==='populateClubChallengePracticeScenario').length-populateBefore).toBe(1);expect(model.matches.filter(m=>!m.is_showcase&&m.status==='completed').length).toBe(48);expect(model.matches.filter(m=>m.is_showcase&&m.status==='completed').length).toBe(1);expect(model.votes.length).toBe(8);report.full_population_browser_calls=1;
  await expect(page.getByText(/^(Players of the Tournament|Highest Scoring Players|Team Player Awards)$/).first()).toBeVisible();await expect(page.getByText('Club A Test 01',{exact:true}).first()).toBeVisible();await expectNoHorizontalOverflow(page);

  await page.getByTestId('cc-tab-live').click();await expect(page.getByTestId('cc-host-round-nav')).toBeVisible();await page.getByTestId('cc-host-round-4').click();await expect(page.getByText('Round 4 Scores',{exact:true})).toBeVisible();expect(model.event.current_round).toBe(12);expect(model.event.status).toBe('completed');const completedR4C1=model.matches.find(m=>m.round_number===4&&m.court_number===1&&!m.is_showcase);const completedRevision=Number(completedR4C1.revision||0);await page.getByTestId('cc-score-r4-c1-a').fill('9');await page.getByTestId('cc-score-r4-c1-b').fill('11');await page.getByTestId('cc-save-score-r4-c1').click();await expect.poll(()=>Number(completedR4C1.revision||0),{timeout:1800}).toBe(completedRevision+1);expect(completedR4C1.score_a).toBe(9);expect(completedR4C1.score_b).toBe(11);expect(model.event.current_round).toBe(12);expect(model.event.status).toBe('completed');report.completed_round_navigation=true;report.completed_score_correction=true;

  await page.getByTestId('cc-tab-draw').click();await expect(page.getByText('Round 12',{exact:true})).toBeVisible();await page.getByTestId('cc-tab-live').click();await expect(page.getByText('Round at a Glance')).toBeVisible();report.revisit_populated_screens=true;

  report.total_function_calls=model.calls.length;report.normal_matches=model.matches.filter(m=>!m.is_showcase).length;report.participants=model.participants.length;
  console.log(`CLUB CHALLENGE HOST ROBOT REPORT\n${JSON.stringify(report,null,2)}`);await testInfo.attach('club-challenge-host-robot-report.json',{body:JSON.stringify(report,null,2),contentType:'application/json'});
});

test('Club Challenge public voter robot: one browser ballot across both teams',async({page},testInfo)=>{
  const participants=[
    {id:'a1',side:'club_a',display_name:'Aoife M.'},{id:'a2',side:'club_a',display_name:'Brian K.'},{id:'b1',side:'club_b',display_name:'Cara D.'},{id:'b2',side:'club_b',display_name:'Declan R.'},
  ];
  const calls=[];
  await page.route('**/api/apps/**',async route=>{const req=route.request(),path=new URL(req.url()).pathname;if(path.includes('/analytics/'))return json(route,{});const marker=`/api/apps/${APP_ID}/functions/`;const i=path.indexOf(marker);if(i<0)return json(route,{});const name=decodeURIComponent(path.slice(i+marker.length).split('/')[0]);let body={};try{body=req.postDataJSON()||{};}catch{}calls.push({name,body});if(name==='getPublicClubChallengeVote')return json(route,{success:true,event:{club_a_name:'Clare',club_b_name:'Galway',pot_status:'open',pot_vote_closes_at:null,junior_display_mode:true,display_token:'ccd_0123456789abcdef0123456789abcdef'},participants});if(name==='castPublicClubChallengePotVote'){await sleep(420);if(!body.voterDeviceId||!body.clubANomineeParticipantId||!body.clubBNomineeParticipantId)return json(route,{error:'Both team choices and device are required.'});return json(route,{success:true,votesRecorded:2,sides:['club_a','club_b']});}return json(route,{});});
  await page.goto('/e2e/clubChallengePublicVoteHarness.html');await expect(page.getByText('Clare vs Galway')).toBeVisible();await expect(page.getByText('One ballot per phone/browser for this Interclub.')).toBeVisible();
  const combos=page.getByRole('combobox');await combos.nth(0).click();await page.getByRole('option',{name:'Aoife M.'}).click();await combos.nth(1).click();await page.getByRole('option',{name:'Cara D.'}).click();
  const castBefore=calls.filter(c=>c.name==='castPublicClubChallengePotVote').length;const started=Date.now();const cast=page.getByRole('button',{name:'Submit My Votes'});await cast.evaluate(el=>{el.click();el.click();});await expect(page.getByRole('button',{name:'Recording…'})).toBeVisible({timeout:250});await expect(page.getByText('Votes recorded')).toBeVisible({timeout:1500});expect(calls.filter(c=>c.name==='castPublicClubChallengePotVote').length-castBefore).toBe(1);await expect(page.getByRole('link',{name:'Back to Live Event'})).toHaveAttribute('href','https://rallyhub.ie/club-challenge/display/ccd_0123456789abcdef0123456789abcdef');const report={vote_ack_ms:Date.now()-started,cast_calls:1,two_team_ballot:true,device_identity:true,live_return_link:true};console.log(`CLUB CHALLENGE PUBLIC VOTE ROBOT REPORT\n${JSON.stringify(report,null,2)}`);await testInfo.attach('club-challenge-public-vote-report.json',{body:JSON.stringify(report,null,2),contentType:'application/json'});
});

test('Club Challenge public Hall Display robot: now/resting/next + disconnect truth',async({page},testInfo)=>{
  const participants=Array.from({length:20},(_,i)=>({id:`hp${i+1}`,display_name:`Player ${i+1}`,side:i<10?'club_a':'club_b',event_rank:(i%10)+1,roster_role:'rotation',reserve_activated:false,status:'active'}));
  const names=ids=>ids.map(id=>participants.find(p=>p.id===id)?.display_name||'Player');
  const current=[];for(let c=1;c<=4;c++){const ids=participants.slice((c-1)*4,c*4).map(p=>p.id);current.push({id:`h-r1-c${c}`,round_number:1,court_number:c,status:'scheduled',winner:'none',score_a:null,score_b:null,is_showcase:false,club_a_participant_ids:ids.slice(0,2),club_b_participant_ids:ids.slice(2),club_a_names:names(ids.slice(0,2)),club_b_names:names(ids.slice(2))});}
  const next=current.map((m,i)=>({...m,id:`h-r2-c${i+1}`,round_number:2,club_a_participant_ids:[participants[(i*4+1)%20].id,participants[(i*4+2)%20].id],club_b_participant_ids:[participants[(i*4+3)%20].id,participants[(i*4+4)%20].id,].filter(Boolean)})).map(m=>({...m,club_a_names:names(m.club_a_participant_ids),club_b_names:names(m.club_b_participant_ids)}));
  const payload={success:true,event:{id:'hall-event',status:'in_progress',club_a_name:'Clare',club_b_name:'Galway',current_round:1,timer_state_json:JSON.stringify({phase:'play',running:false,remaining_seconds:480,started_at:null,round:1}),timer_revision:1,junior_display_mode:true,win_points:2,draw_points:1,loss_points:0},participants,matches:[...current,...next]};
  await page.route('**/api/apps/**',async route=>{const path=new URL(route.request().url()).pathname;if(path.includes('/analytics/'))return json(route,{});if(path.includes('/functions/getPublicClubChallengeDisplay'))return json(route,payload);return json(route,{});});
  await page.goto('/e2e/clubChallengePublicDisplayHarness.html');await expect(page.getByText('On Court Now')).toBeVisible();await expect(page.getByText('Resting This Round')).toBeVisible();await expect(page.getByText('Up Next · Round 2')).toBeVisible();await expect(page.getByText('Player 17',{exact:true}).first()).toBeVisible();await page.getByRole('button',{name:'Teams'}).click();await expect(page.getByRole('heading',{name:'Teams'})).toBeVisible();await expect(page.getByText('Player 1',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Results'}).click();await expect(page.getByRole('heading',{name:'Match Results'})).toBeVisible();await page.getByRole('button',{name:'Live'}).click();await expect(page.getByText('On Court Now')).toBeVisible();await page.evaluate(()=>window.dispatchEvent(new Event('offline')));await expect(page.getByText(/Connection lost — showing last known state/)).toBeVisible();await page.evaluate(()=>window.dispatchEvent(new Event('online')));await expect(page.getByText(/Connection lost — showing last known state/)).toBeHidden({timeout:1200});await expectNoHorizontalOverflow(page);const report={now:true,resting:true,next:true,disconnect_warning:true,reconnect:true};console.log(`CLUB CHALLENGE PUBLIC DISPLAY ROBOT REPORT\n${JSON.stringify(report,null,2)}`);await testInfo.attach('club-challenge-public-display-report.json',{body:JSON.stringify(report,null,2),contentType:'application/json'});
});

test('Completed player link robot: Final landing, alphabetical teams, Summary and integrated voting have no dead end',async({page},testInfo)=>{
  const participants=[
    {id:'a-z',side:'club_a',display_name:'Zara Player',event_rank:1,roster_role:'rotation',status:'active'},
    {id:'a-a',side:'club_a',display_name:'Aoife Player',event_rank:3,roster_role:'rotation',status:'active'},
    {id:'a-b',side:'club_a',display_name:'Brian Player',event_rank:2,roster_role:'rotation',status:'active'},
    {id:'b-e',side:'club_b',display_name:'Eoin Player',event_rank:1,roster_role:'rotation',status:'active'},
    {id:'b-c',side:'club_b',display_name:'Cara Player',event_rank:3,roster_role:'rotation',status:'active'},
    {id:'b-d',side:'club_b',display_name:'Declan Player',event_rank:2,roster_role:'rotation',status:'active'},
  ];
  const matches=[
    {id:'r1c1',round_number:1,court_number:1,status:'completed',winner:'club_a',score_a:11,score_b:8,is_showcase:false,club_a_names:['Aoife Player','Brian Player'],club_b_names:['Cara Player','Declan Player'],club_a_participant_ids:['a-a','a-b'],club_b_participant_ids:['b-c','b-d']},
    {id:'r2c1',round_number:2,court_number:1,status:'completed',winner:'club_b',score_a:7,score_b:11,is_showcase:false,club_a_names:['Zara Player','Aoife Player'],club_b_names:['Eoin Player','Cara Player'],club_a_participant_ids:['a-z','a-a'],club_b_participant_ids:['b-e','b-c']},
    {id:'r2c2',round_number:2,court_number:2,status:'completed',winner:'club_a',score_a:11,score_b:9,is_showcase:false,club_a_names:['Brian Player','Zara Player'],club_b_names:['Declan Player','Eoin Player'],club_a_participant_ids:['a-b','a-z'],club_b_participant_ids:['b-d','b-e']},
  ];
  const event={id:'completed-player-link',status:'completed',club_a_name:'Banner Strikers',club_b_name:'Banner Smashers',current_round:2,planned_rounds:2,courts:2,timer_state_json:JSON.stringify({phase:'play',running:false,remaining_seconds:0,started_at:null,round:2}),play_minutes:10,changeover_minutes:2,normal_match_type:'timed',timed_draws_allowed:true,include_break:false,pot_enabled:true,pot_status:'open',pot_voting_token:'ccv_integrated_test',pot_vote_closes_at:null,win_points:2,draw_points:1,loss_points:0};
  const calls=[];
  await page.route('**/api/apps/**',async route=>{const req=route.request(),path=new URL(req.url()).pathname;if(path.includes('/analytics/'))return json(route,{});const marker=`/api/apps/${APP_ID}/functions/`;const i=path.indexOf(marker);if(i<0)return json(route,{});const name=decodeURIComponent(path.slice(i+marker.length).split('/')[0]);let body={};try{body=req.postDataJSON()||{};}catch{}calls.push({name,body});if(name==='getPublicClubChallengeDisplay')return json(route,{success:true,event,participants,matches});if(name==='castPublicClubChallengePotVote'){await sleep(220);return json(route,{success:true,votesRecorded:2,sides:['club_a','club_b']});}return json(route,{});});
  await page.goto('/e2e/clubChallengePublicDisplayHarness.html');
  await expect(page.getByText('Final Result',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Final',exact:true})).toBeVisible();

  await page.getByRole('button',{name:'Teams',exact:true}).click();await expect(page.getByRole('heading',{name:'Teams'})).toBeVisible();
  const aTeam=page.getByRole('heading',{name:'Banner Strikers'}).locator('xpath=../..');const aText=await aTeam.innerText();expect(aText.indexOf('Aoife Player')).toBeLessThan(aText.indexOf('Brian Player'));expect(aText.indexOf('Brian Player')).toBeLessThan(aText.indexOf('Zara Player'));

  await expect(page.getByRole('button',{name:'Event Info',exact:true})).toHaveCount(0);

  await page.getByRole('button',{name:'Summary',exact:true}).click();await expect(page.getByRole('heading',{name:'Interclub Summary'})).toBeVisible();await expect(page.getByRole('heading',{name:'Round 1'})).toBeVisible();await expect(page.getByRole('heading',{name:'Round 2'})).toBeVisible();

  await page.getByRole('button',{name:'Vote · Open',exact:true}).click();await expect(page.getByRole('heading',{name:'Players of the Tournament'})).toBeVisible();const combos=page.getByRole('combobox');await combos.nth(0).selectOption('a-a');await combos.nth(1).selectOption('b-c');const before=calls.filter(c=>c.name==='castPublicClubChallengePotVote').length;await page.getByRole('button',{name:'Submit My Votes'}).evaluate(el=>{el.click();el.click();});await expect(page.getByText('Votes recorded')).toBeVisible({timeout:1200});expect(calls.filter(c=>c.name==='castPublicClubChallengePotVote').length-before).toBe(1);
  await page.getByRole('button',{name:'Back to Summary'}).click();await expect(page.getByRole('heading',{name:'Interclub Summary'})).toBeVisible();await page.getByRole('button',{name:'Final',exact:true}).click();await expect(page.getByText('Final Result',{exact:true})).toBeVisible();await expectNoHorizontalOverflow(page);
  const report={final_landing:true,alphabetical_public_teams:true,event_info_suppressed_after_completion:true,round_summary:true,integrated_vote:true,return_to_summary:true,return_to_final:true};console.log(`COMPLETED PLAYER LINK ROBOT REPORT\n${JSON.stringify(report,null,2)}`);await testInfo.attach('completed-player-link-report.json',{body:JSON.stringify(report,null,2),contentType:'application/json'});
});

test('Live recovery robot: stale timer is silent, break controls work, and host returns to the next round',async({page},testInfo)=>{
  const model=createClubChallengeModel();await installHallDeviceMocks(page);await installClubChallengeBackend(page,model);
  const now=new Date(),start=new Date(Date.now()-90*60000);model.tournament.start_date=now.toISOString().slice(0,10);model.tournament.status='In Progress';
  const hhmm=`${String(start.getHours()).padStart(2,'0')}:${String(start.getMinutes()).padStart(2,'0')}`;
  model.event={id:'cc-live-recovery',tenant_id:model.tournament.tenant_id,tournament_id:model.tournament.id,club_a_name:'Clare Blue',club_b_name:'Clare Gold',status:'in_progress',current_round:6,planned_rounds:12,courts:4,available_minutes:180,scheduled_start_time:hhmm,actual_started_at:now.toISOString(),play_minutes:10,changeover_minutes:2,include_break:true,break_minutes:20,break_after_round:6,normal_match_type:'timed',timed_draws_allowed:true,showcase_enabled:true,pot_enabled:false,win_points:2,draw_points:1,loss_points:0,timer_revision:2,timer_state_json:JSON.stringify({phase:'play',running:false,remaining_seconds:0,started_at:null,round:6}),event_pack_stale:false};
  model.participants=Array.from({length:32},(_,i)=>({id:`lrp-${i+1}`,challenge_event_id:model.event.id,tournament_id:model.tournament.id,side:i<16?'club_a':'club_b',display_name:`Live Player ${String(i+1).padStart(2,'0')}`,event_rank:(i%16)+1,roster_role:'rotation',status:'active',available_from_round:1}));
  for(const round of [6,7,8])for(let court=1;court<=4;court++){const ai=(court-1)*2,bi=16+(court-1)*2;model.matches.push({id:`lr-r${round}-c${court}`,challenge_event_id:model.event.id,tournament_id:model.tournament.id,round_number:round,court_number:court,status:'scheduled',winner:'none',revision:0,is_showcase:false,club_a_participant_ids:[model.participants[ai].id,model.participants[ai+1].id],club_b_participant_ids:[model.participants[bi].id,model.participants[bi+1].id],club_a_names:[model.participants[ai].display_name,model.participants[ai+1].display_name],club_b_names:[model.participants[bi].display_name,model.participants[bi+1].display_name]});}
  await page.goto('/e2e/clubChallengeHarness.html');await page.getByTestId('cc-tab-live').click();await expect(page.getByText('Round at a Glance')).toBeVisible();await expect(page.getByText('RECOVERY NEEDED')).toBeVisible();
  await page.waitForTimeout(400);expect((await page.evaluate(()=>window.__ccDevice.speech)).length).toBe(0);
  await page.getByTestId('cc-sticky-host-bar').getByRole('button',{name:/^Start 20-min Break/}).click();await expect(page.getByText('Break now',{exact:false}).first()).toBeVisible({timeout:1600});await expect(page.getByText('20:00').first()).toBeVisible();
  const fiveButtons=page.getByRole('button',{name:'5 min'});await expect(fiveButtons).toHaveCount(4);await fiveButtons.nth(0).click();await expect.poll(()=>JSON.parse(model.event.timer_state_json).remaining_seconds,{timeout:1200}).toBe(900);await fiveButtons.nth(1).click();await expect.poll(()=>JSON.parse(model.event.timer_state_json).remaining_seconds,{timeout:1200}).toBe(1200);
  await page.getByRole('button',{name:/End Break Early/}).first().click();await expect(page.getByText('Round 7/12',{exact:true})).toBeVisible({timeout:1600});await expect(page.getByText('Up next · Round 8')).toBeVisible();await expectNoHorizontalOverflow(page);
  const report={historic_refresh_silent:true,recovery_guide:true,break_minus:true,break_plus:true,end_break_to_next_round:true};console.log(`LIVE RECOVERY ROBOT REPORT\n${JSON.stringify(report,null,2)}`);await testInfo.attach('live-recovery-report.json',{body:JSON.stringify(report,null,2),contentType:'application/json'});
});
test('Interclub print control prints all cut-out slips alone or with the score sheet',async({page,browser},testInfo)=>{
 const {execFileSync}=await import('node:child_process');
 const model=createClubChallengeModel();
 model.event={id:'cc-event-e2e',tournament_id:model.tournament.id,tenant_id:model.tournament.tenant_id,club_a_name:'Fixture Clare',club_b_name:'Fixture Galway',status:'draw_approved',planned_rounds:5,courts:4,event_pack_version:1,junior_display_mode:true};
 model.matches=Array.from({length:18},(_,i)=>({
  id:'fixture-'+i,tournament_id:model.tournament.id,challenge_event_id:model.event.id,
  round_number:Math.floor(i/4)+1,court_number:i%4+1,match_number:i+1,status:i===15?'not_played':'scheduled',
  club_a_names:['Aisling O’Shea','Colm Ryan'],club_b_names:['Finn Byrne','Aoibhín Ní Mhaoileachlainn'],
  club_a_participant_ids:['left-1','left-2'],club_b_participant_ids:['right-1','right-2'],
  ...(i===17?{is_showcase:true,round_number:6}:{}),
 }));
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await installHallDeviceMocks(page);
 await installClubChallengeBackend(page,model);
 await page.goto('/e2e/clubChallengeHarness.html');
 const open=page.getByRole('button',{name:/Print Sheets · Pack/});
 await expect(open).toBeVisible({timeout:8000});
 await open.click();
 let checkbox=page.getByRole('checkbox',{name:/Cut-out Match Slips/});
 await expect(checkbox).toBeEnabled();
 await expect(checkbox).not.toBeChecked();
 const score=page.getByRole('checkbox',{name:/Master Score Sheet/});
 await score.uncheck();
 await checkbox.check();
 await expect(page.getByText('Selected print total').locator('..')).toContainText('2 pages');

 async function printSnapshot(path,wanted,counts){
  await page.getByRole('button',{name:'Print selected sheets'}).click();
  await expect.poll(async()=>page.evaluate(()=>{
    const d=[...document.querySelectorAll('iframe')].map(f=>f.contentDocument).filter(d=>d?.querySelector('[data-match-slip]')).at(-1);
    return d?d.querySelectorAll('[data-match-slip]').length:0
  }),{timeout:8000}).toBe(17);
  const html=await page.evaluate(()=>{
    const d=[...document.querySelectorAll('iframe')].map(f=>f.contentDocument).filter(d=>d?.querySelector('[data-match-slip]')).at(-1);
    const snapshot='<!doctype html>'+d.documentElement.outerHTML;
    return snapshot;
  });
  const doc=await browser.newPage();
  await doc.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  await doc.setContent(html);
  expect(await doc.locator('[data-match-slip]').count()).toBe(17);
  expect(await doc.locator('.rhpp-slip-brand img').count()).toBe(17);
  await expect(doc.locator('[data-match-slip="Match 18"]')).toContainText('Showcase');
  await expect(doc.locator('[data-match-slip="Match 18"]')).toContainText('Aoibhín M.');
  await expect(doc.locator('[data-match-slip="Match 18"]')).not.toContainText('Ní Mhaoileachlainn');
  expect(await doc.locator('[data-match-slip="Match 16"]').count()).toBe(0);
  await doc.pdf({path,format:'A4',preferCSSPageSize:true,printBackground:true});
  await doc.close();
  const meta=execFileSync('pdfinfo',['-f','1','-l',String(wanted.length),path],{encoding:'utf8'});
  expect(Number(meta.match(/^Pages:\s+(\d+)$/m)?.[1])).toBe(wanted.length);
  expect([...meta.matchAll(/^Page\s+\d+\s+size:\s+([\d.]+)\s+x\s+([\d.]+)/gm)].map(([,w,h])=>Number(w)>Number(h)?'L':'P')).toEqual(wanted);
  const texts=execFileSync('pdftotext',['-layout',path,'-'],{encoding:'utf8'}).split('\f');
  expect(texts.slice(0,wanted.length).map(p=>(p.match(/Opponent signature/g)||[]).length)).toEqual(counts);
 }
 await printSnapshot(testInfo.outputPath('interclub-slips.pdf'),['P','P'],[16,1]);
 await open.click();
 await score.check();
 await expect(page.getByText('Selected print total').locator('..')).toContainText('3 pages');
 await printSnapshot(testInfo.outputPath('interclub-mixed.pdf'),['L','P','P'],[0,16,1]);
 expect(model.entityWrites.filter(x=>x.entity==='ClubChallengeMatch')).toHaveLength(0);
});
