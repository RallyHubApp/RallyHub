import React from 'react';
import QRCode from 'qrcode';
import rallyHubLogoApprovedUrl from '@/assets/rallyhub-logo-approved.webp';
import MatchScoreSlips, {matchSlipStyles} from '@/components/print/MatchScoreSlips';
import {interclubMatchSlips,matchSlipPages} from '@/lib/matchScoreSlips.mjs';
const RALLYHUB_LOGO_URL = rallyHubLogoApprovedUrl;
const NAVY = '#0b2e59';
const BLUE = '#07558d';
const GREEN = '#0b914a';
const COPYRIGHT = () => `© ${new Intl.DateTimeFormat('en-IE', { year: 'numeric', timeZone: 'Europe/Dublin' }).format(new Date())} RallyHub. All rights reserved.`;

function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function fmtDate(value) {
  if (!value) return '________________';
  try {
    return new Date(value + (String(value).length === 10 ? 'T12:00:00' : '')).toLocaleDateString('en-IE', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  } catch {
    return String(value);
  }
}

function shortGender(value) {
  const v = String(value || '').trim().toLowerCase();
  if (v.startsWith('f')) return 'F';
  if (v.startsWith('m')) return 'M';
  return '';
}

function RallyHubBrand({ small=false }) {
  return <div className={small ? 'rhpp-brand rhpp-brand-small' : 'rhpp-brand'}>
    <img src={RALLYHUB_LOGO_URL} alt="RallyHub · Play Connect Belong" />
  </div>;
}

function ScriptTagline() {
  return <div className="rhpp-script-tag">Play<br/>Connect<br/>Belong<span /></div>;
}

function StandardHeader({ event, tournament, title, schedule=false }) {
  return <header className={schedule ? 'rhpp-header rhpp-header-schedule' : 'rhpp-header'}>
    <RallyHubBrand />
    <div className="rhpp-heading">
      <div className="rhpp-kicker">INTERCLUB</div>
      <h1>{event.club_a_name} vs {event.club_b_name}</h1>
      <h2>{title}</h2>
      <p>{tournament?.location || 'Venue: __________________'} <span>│</span> Date: {fmtDate(tournament?.start_date)}</p>
    </div>
    {!schedule && <ScriptTagline />}
  </header>;
}

function ScoreHeader({ event, tournament, title='Master Score Sheet' }) {
  const team = (name, logo, sideClass) => <div className={'rhpp-score-team '+sideClass}>
    {logo && <img src={logo} alt="" />}
    <strong>{name}</strong>
  </div>;
  return <header className="rhpp-score-header">
    <div className="rhpp-score-top">
      <RallyHubBrand />
      <div className="rhpp-score-heading">
        <div className="rhpp-kicker">INTERCLUB</div>
        <h1>{event.club_a_name} vs {event.club_b_name}</h1>
        <h2>{title}</h2>
      </div>
      <ScriptTagline />
    </div>
    <div className="rhpp-score-team-row">
      {team(event.club_a_name, event.club_a_logo_url, 'rhpp-score-team-a')}
      <p>{tournament?.location || 'Venue: __________________'} <span>│</span> Date: {fmtDate(tournament?.start_date)}</p>
      {team(event.club_b_name, event.club_b_logo_url, 'rhpp-score-team-b')}
    </div>
  </header>;
}

function Footer({ sourceNote='', scoreSheet=false }) {
  return <footer className={scoreSheet ? 'rhpp-footer rhpp-score-footer' : 'rhpp-footer'}>
    <svg className="rhpp-wave" viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0,34 C185,2 340,53 515,38 C700,20 835,8 1000,18" fill="none" stroke="#0b67b2" strokeWidth="5"/>
    </svg>
    <div className="rhpp-footer-row">
      <div className="rhpp-footer-powered"><span>Powered by</span><RallyHubBrand small /></div>
      <div className="rhpp-footer-tagline">Play <span>•</span> Connect <span>•</span> Belong</div>
      <div className="rhpp-footer-right">
        {sourceNote && <span className="rhpp-footer-source">{sourceNote}</span>}
        <span className="rhpp-footer-copy">{COPYRIGHT()}</span>
      </div>
    </div>
  </footer>;
}

function Page({ children, className='' }) {
  return <section className={'rhpp-page '+className}>{children}</section>;
}

function fixtureFor(matches, round, court) {
  return matches.find(m => Number(m.round_number) === Number(round) && Number(m.court_number) === Number(court));
}

function PairNames({ names=[] }) {
  return <>{names.join(' & ') || '—'}</>;
}

function MasterScorePage({ event, tournament, matches, rounds, courts, title='Master Score Sheet' }) {
  return <Page className="rhpp-score-page">
    <ScoreHeader event={event} tournament={tournament} title={title} />
    <div className="rhpp-score-grid">
      <div className="rhpp-score-grid-head rhpp-score-grid-round-head">Round</div>
      {courts.map(c => <div key={`head-${c}`} className="rhpp-score-grid-head">Court {c}</div>)}
      {rounds.map(round => <React.Fragment key={round}>
        <div className="rhpp-round-number">{round}</div>
        {courts.map(court => {
          const m = fixtureFor(matches, round, court);
          return <div key={court} className="rhpp-score-cell">
            {m ? <div className="rhpp-score-match">
              <div className="rhpp-score-name rhpp-score-name-a"><PairNames names={m.club_a_names || []}/></div>
              <div className="rhpp-score-boxes"><span /><b>–</b><span /></div>
              <div className="rhpp-score-name rhpp-score-name-b"><PairNames names={m.club_b_names || []}/></div>
            </div> : <div className="rhpp-empty">No match</div>}
          </div>;
        })}
      </React.Fragment>)}
    </div>
    <div className="rhpp-score-bottom">
      <div className="rhpp-notes-box"><strong>Notes</strong><i/><i/><i/><i/></div>
      <div className="rhpp-reminders">
        <strong>Quick Reminders</strong>
        <ul><li>Write the score here first if the desk is busy</li><li>Enter it in RallyHub as soon as practical</li><li>Keep this sheet as the paper backup</li></ul>
      </div>
    </div>
    <Footer scoreSheet />
  </Page>;
}

function plannedPrintHandovers(participants=[]) {
  return participants
    .filter(p => p.replacement_for_participant_id && Number(p.replacement_effective_round || p.available_from_round || 0) > 0)
    .map(p => ({
      fromId:String(p.replacement_for_participant_id),
      toId:String(p.id),
      toName:p.display_name || 'Replacement player',
      effectiveRound:Number(p.replacement_effective_round || p.available_from_round),
    }));
}

function applyPlannedPrintHandovers(matches, handovers=[]) {
  if (!handovers.length) return matches;
  return matches.map(match => {
    const next = {
      ...match,
      club_a_names:[...(match.club_a_names || [])],
      club_b_names:[...(match.club_b_names || [])],
      club_a_participant_ids:[...(match.club_a_participant_ids || [])],
      club_b_participant_ids:[...(match.club_b_participant_ids || [])],
    };
    handovers.forEach(h => {
      if (Number(match.round_number || 0) < h.effectiveRound) return;
      for (const side of ['a','b']) {
        const idsKey = `club_${side}_participant_ids`;
        const namesKey = `club_${side}_names`;
        const idx = next[idsKey].indexOf(h.fromId);
        if (idx >= 0) {
          next[idsKey][idx] = h.toId;
          next[namesKey][idx] = h.toName;
        }
      }
    });
    return next;
  });
}

function participantAvailableInRound(p, round, lastScheduledById) {
  if ((p.roster_role || 'rotation') === 'reserve' && !p.reserve_activated) return false;
  const from = Number(p.available_from_round || p.replacement_effective_round || 1);
  if (round < from) return false;
  if (['withdrawn','injured','replaced'].includes(p.status)) {
    const last = Number(lastScheduledById[p.id] || 0);
    return last > 0 && round <= last;
  }
  return true;
}

function RoundSchedule({ event, matches, participants, round, courts, lastScheduledById }) {
  const roundMatches = matches.filter(m => Number(m.round_number) === round);
  const activeIds = new Set(roundMatches.flatMap(m => [...(m.club_a_participant_ids || []), ...(m.club_b_participant_ids || [])]));
  const resting = participants.filter(p => ['club_a','club_b'].includes(p.side) && participantAvailableInRound(p, round, lastScheduledById) && !activeIds.has(p.id));
  const restingA = resting.filter(p => p.side === 'club_a').sort((a,b)=>Number(a.event_rank||999)-Number(b.event_rank||999));
  const restingB = resting.filter(p => p.side === 'club_b').sort((a,b)=>Number(a.event_rank||999)-Number(b.event_rank||999));
  const restRows = Math.max(restingA.length, restingB.length, 1);

  return <div className="rhpp-round-block">
    <div className="rhpp-round-band">Round {round}</div>
    <div className="rhpp-court-grid">
      {courts.map(court => {
        const m = fixtureFor(roundMatches, round, court);
        return <div className="rhpp-court-card" key={court}>
          <div className="rhpp-court-head">Court {court}</div>
          {m ? <div className="rhpp-court-body">
            <div><PairNames names={m.club_a_names || []}/></div>
            <em>vs</em>
            <div><PairNames names={m.club_b_names || []}/></div>
          </div> : <div className="rhpp-court-body rhpp-empty">No match scheduled</div>}
        </div>;
      })}
    </div>
    <div className="rhpp-rest-wrap">
      <div className="rhpp-rest-title">Resting this round</div>
      <div className="rhpp-rest-heads"><strong>{event.club_a_name}</strong><strong>{event.club_b_name}</strong></div>
      {Array.from({length:restRows},(_,i)=><div className="rhpp-rest-row" key={i}>
        <span>{restingA[i]?.display_name || ''}</span>
        <span>{restingB[i]?.display_name || ''}</span>
      </div>)}
    </div>
    {event.include_break && Number(event.break_after_round) === round && <div className="rhpp-break">{event.break_minutes}-minute break after Round {round}</div>}
  </div>;
}

function MasterSchedulePage({ event, tournament, matches, participants, rounds, lastScheduledById, pageIndex, totalPages }) {
  const courts = Array.from({length:Number(event.courts || 4)},(_,i)=>i+1);
  return <Page className="rhpp-schedule-page">
    <StandardHeader event={event} tournament={tournament} title="Master Schedule / Court Assignment" schedule />
    <div className="rhpp-schedule-stack">
      {rounds.map(round => <RoundSchedule key={round} event={event} matches={matches} participants={participants} round={round} courts={courts} lastScheduledById={lastScheduledById} />)}
    </div>
    <div className="rhpp-page-number">Rounds {rounds[0]}–{rounds[rounds.length-1]} · Page {pageIndex+1} of {totalPages}</div>
    <Footer sourceNote="Auto-populated from RallyHub draw and round schedule." />
  </Page>;
}

function RosterTable({ event, side, players, order='ranked' }) {
  const isA = side === 'club_a';
  const name = isA ? event.club_a_name : event.club_b_name;
  const logo = isA ? event.club_a_logo_url : event.club_b_logo_url;
  const primary = isA ? event.club_a_primary_colour : event.club_b_primary_colour;
  const secondary = isA ? event.club_a_secondary_colour : event.club_b_secondary_colour;
  const alphabetical = (a,b) => String(a.display_name || '').localeCompare(String(b.display_name || ''), 'en', { sensitivity:'base' });
  const ranked = (a,b) => Number(a.event_rank || 999) - Number(b.event_rank || 999);
  const sorter = order === 'alphabetical' ? alphabetical : ranked;
  const rotation = players.filter(p => (p.roster_role || 'rotation') !== 'reserve').sort(sorter);
  const reserves = players.filter(p => (p.roster_role || 'rotation') === 'reserve').sort(sorter).slice(0,4);
  const showRank = order === 'ranked';

  return <div className={`rhpp-roster rhpp-roster-${order}`}>
    <div className="rhpp-roster-title" style={{background:secondary || '#eef4f8', borderColor:primary || BLUE}}>
      {logo && <img src={logo} alt="" />}<strong>{name}</strong>
    </div>
    {showRank ? <table><thead><tr><th>No.</th><th>Player Name</th><th>M / F</th><th>Notes</th></tr></thead>
      <tbody>{Array.from({length:Math.max(16, rotation.length)},(_,i)=>{
        const p=rotation[i];
        return <tr key={i}><td>{p?.event_rank || i+1}</td><td>{p?.display_name || ''}</td><td>{p ? shortGender(p.gender) : ''}</td><td>{p && p.status !== 'active' ? p.status : ''}</td></tr>;
      })}</tbody>
    </table> : <table><thead><tr><th>Player Name</th><th>Present</th><th>Notes</th></tr></thead>
      <tbody>{Array.from({length:Math.max(16, rotation.length)},(_,i)=>{
        const p=rotation[i];
        return <tr key={i}><td>{p?.display_name || ''}</td><td className="rhpp-check-box-cell">{p ? '□' : ''}</td><td>{p && p.status !== 'active' ? p.status : ''}</td></tr>;
      })}</tbody>
    </table>}
    <div className="rhpp-reserve-title">Reserves</div>
    {showRank ? <table className="rhpp-reserves"><tbody>{Array.from({length:4},(_,i)=>{
      const p=reserves[i]; return <tr key={i}><td>R{i+1}</td><td>{p?.display_name || ''}</td></tr>;
    })}</tbody></table> : <table className="rhpp-reserves rhpp-reserves-checkin"><tbody>{Array.from({length:4},(_,i)=>{
      const p=reserves[i]; return <tr key={i}><td>{p?.display_name || ''}</td><td className="rhpp-check-box-cell">{p ? '□' : ''}</td><td></td></tr>;
    })}</tbody></table>}
  </div>;
}

function TeamRosterPage({ event, tournament, participants, order='ranked' }) {
  const a = participants.filter(p => p.side === 'club_a');
  const b = participants.filter(p => p.side === 'club_b');
  const alphabetical = order === 'alphabetical';
  const title = alphabetical ? 'Player Check-In · Alphabetical' : 'Team Ranking · Private Host Copy';

  return <Page className="rhpp-roster-page">
    <StandardHeader event={event} tournament={tournament} title={title} />
    {alphabetical ? <div className="rhpp-roster-note">Player-facing check-in copy · alphabetical only · no event ranking shown</div> : <div className="rhpp-roster-note rhpp-host-note">Host / admin only · contains the working event ranking</div>}
    <div className="rhpp-roster-layout">
      <RosterTable event={event} side="club_a" players={a} order={order} />
      <RosterTable event={event} side="club_b" players={b} order={order} />
    </div>
    <Footer />
  </Page>;
}

function RuleCard({ n, title, children }) {
  return <div className="rhpp-rule"><div className="rhpp-rule-number">{n}</div><div><h3>{n}. {title}</h3>{children}</div></div>;
}

function wifiQrValue(ssid='', password='') {
  const esc = value => String(value || '').replace(/([\\;,:"])/g, '\\$1');
  return ssid && password ? `WIFI:T:WPA;S:${esc(ssid)};P:${esc(password)};;` : '';
}

function PrintQr({ value, label }) {
  const [src, setSrc] = React.useState('');
  React.useEffect(() => {
    let active = true;
    setSrc('');
    if (!value) return () => { active = false; };
    QRCode.toDataURL(String(value), {
      errorCorrectionLevel:'M',
      margin:4,
      width:512,
      color:{ dark:'#000000', light:'#FFFFFF' },
    }).then(dataUrl => { if (active) setSrc(dataUrl); }).catch(() => { if (active) setSrc(''); });
    return () => { active = false; };
  }, [value]);
  return src
    ? <img className="rhpp-qr-image" data-rh-qr-ready="true" src={src} alt={label || 'QR code'} />
    : <div className="rhpp-qr-pending" data-rh-qr-ready="false">Preparing QR…</div>;
}

function BriefingPage({ event, tournament, roundsCount, courtsCount, displayUrl, votingUrl, wifiSsid='', wifiPassword='' }) {
  const format = event.normal_match_type === 'timed'
    ? `Timed rounds · ${event.play_minutes || 0} minutes${event.timed_draws_allowed === false ? ' · no draws' : ' · draws allowed'}`
    : `First to ${event.normal_target_points || 11} · win by ${event.normal_win_by || 1}`;
  const etiquette = [
    'Greet players and show courtesy throughout the event.',
    'Call “Ball!” clearly for a stray ball; stop play immediately when you hear it.',
    'Announce the score clearly before every serve.',
    'Make fair, prompt line calls — if in doubt, it’s in.',
    'Respect the call; handle disagreements calmly and ask an official if needed.',
    'Only replay a point when a stray ball genuinely interrupts play.',
    'Report results promptly and treat the venue and equipment with care.',
    'Have fun, support both teams and represent your club with pride.'
  ];
  return <Page className="rhpp-briefing-page">
    <StandardHeader event={event} tournament={tournament} title="Event Briefing & Rules" />
    <div className="rhpp-rule-columns">
      <div className="rhpp-rule-column">
        <RuleCard n="1" title="Format"><ul><li>{courtsCount} courts · {roundsCount} rounds</li><li>Pairs are pre-drawn and shown on the schedule</li><li>{format}</li><li>Scoring: {event.win_points ?? 2} points for a win{Number(event.draw_points ?? 1) ? ` · ${event.draw_points ?? 1} for a draw` : ''}</li></ul></RuleCard>
        <RuleCard n="2" title="During the Event"><ul><li>Be ready when your court is called</li><li>Keep to the published schedule and change over promptly</li><li>Report scores to the host / desk</li></ul></RuleCard>
      </div>
      <div className="rhpp-rule-column">
        <RuleCard n="3" title="Break"><ul>{event.include_break ? <><li>{event.break_minutes}-minute break after Round {event.break_after_round}</li><li>Host may shorten the break if needed</li><li>Be ready for Round {Number(event.break_after_round || 0)+1}</li></> : <li>No scheduled mid-event break</li>}</ul></RuleCard>
        <RuleCard n="4" title="Substitutions / Withdrawals"><ul><li>Tell the host immediately if you cannot continue</li><li>A reserve or approved replacement may be used</li><li>Completed results do not change</li></ul></RuleCard>
        <RuleCard n="5" title="Showcase Final (if included)"><ul><li>Each team selects two players</li><li>Host chooses 11 or 15 · win by 1 or 2</li><li>Exhibition Showcase does not alter the Interclub result</li></ul></RuleCard>
      </div>
    </div>
    <section className="rhpp-etiquette-compact"><h3>Interclub Etiquette</h3><div>{etiquette.map((item,i)=><p key={item}><b>{i+1}</b><span>{item}</span></p>)}</div></section>
    {(displayUrl || votingUrl || (wifiSsid && wifiPassword)) && <div className="rhpp-public-links">
      {displayUrl && <div className="rhpp-public-card rhpp-live-card">
        <div className="rhpp-public-qr"><PrintQr value={displayUrl} label="Player / Live Event View QR code" /></div>
        <div><h3>Player / Live Event View</h3><p>Courts, rests, live scores and results.</p><small>{displayUrl}</small></div>
      </div>}
      {wifiSsid && wifiPassword && <div className="rhpp-public-card rhpp-wifi-card">
        <div className="rhpp-public-qr"><PrintQr value={wifiQrValue(wifiSsid,wifiPassword)} label="Venue Wi-Fi QR code" /></div>
        <div><h3>Venue Wi‑Fi</h3><p><strong>Network:</strong> {wifiSsid}<br/><strong>Password:</strong> {wifiPassword}</p><small>Scan to join, or enter manually.</small></div>
      </div>}
      {votingUrl && <div className="rhpp-public-card rhpp-vote-card">
        <div className="rhpp-public-qr"><PrintQr value={votingUrl} label="Player voting QR code" /></div>
        <div><h3>Player Voting</h3><p>Optional separate QR selected by the host.</p><small>{votingUrl}</small></div>
      </div>}
    </div>}
    <div className="rhpp-most-important"><strong>Good people · Great games · Stronger together</strong><span>Be fair, have fun and represent your team with pride.</span></div>
    <Footer />
  </Page>;
}

function FinalResultPage({ event, tournament, score, overallScore, showcaseMatch, courtsCount, roundsCount }) {
  const winner = overallScore.clubA === overallScore.clubB ? 'Overall draw' : (overallScore.clubA > overallScore.clubB ? event.club_a_name : event.club_b_name);
  return <Page className="rhpp-result-page">
    <StandardHeader event={event} tournament={tournament} title="Final Result" />
    <div className="rhpp-result-layout">
      <main>
        <div className="rhpp-team-score-grid">
          <div className="a" style={{borderTopColor:event.club_a_primary_colour || '#155eaa'}}>
            {event.club_a_logo_url && <img src={event.club_a_logo_url} alt="" />}<strong>{event.club_a_name}</strong><b>{overallScore.clubA}</b><small>Interclub points</small>
          </div>
          <div className="b" style={{borderTopColor:event.club_b_primary_colour || '#8b1e24'}}>
            {event.club_b_logo_url && <img src={event.club_b_logo_url} alt="" />}<strong>{event.club_b_name}</strong><b>{overallScore.clubB}</b><small>Interclub points</small>
          </div>
        </div>
        <div className="rhpp-result-stats">
          <div><b>{score.matchesWonA}</b><span>{event.club_a_name} wins</span></div>
          <div><b>{score.draws}</b><span>Draws</span></div>
          <div><b>{score.matchesWonB}</b><span>{event.club_b_name} wins</span></div>
          <div><b>{score.gamePointsA}</b><span>Points scored</span></div>
          <div><b>{score.gamePointDifference >= 0 ? '+' : ''}{score.gamePointDifference}</b><span>Point differential</span></div>
          <div><b>{score.gamePointsB}</b><span>Points scored</span></div>
        </div>
        {showcaseMatch && ['completed','draw'].includes(showcaseMatch.status) && <div className="rhpp-showcase-result">
          <strong>{showcaseMatch.showcase_mode === 'exhibition' ? 'Showcase Final (Exhibition)' : 'Showcase Tiebreak Final'}</strong>
          <b>{event.club_a_name} {showcaseMatch.score_a} – {showcaseMatch.score_b} {event.club_b_name}</b>
          <span>{(showcaseMatch.club_a_names || []).join(' & ')} vs {(showcaseMatch.club_b_names || []).join(' & ')}</span>
          <small>First to {showcaseMatch.showcase_target_points || 11} · win by {showcaseMatch.showcase_win_by || 1}{showcaseMatch.showcase_mode === 'exhibition' ? ' · Interclub result unchanged' : ''}</small>
        </div>}
        <div className="rhpp-winner">Final result: <strong>{winner}</strong></div>
      </main>
      <aside className="rhpp-signoff">
        <h3>Event Details</h3><p><b>Date:</b> {fmtDate(tournament?.start_date)}</p><p><b>Venue:</b> {tournament?.location || '________________'}</p><p><b>Format:</b> {courtsCount} courts · {roundsCount} rounds</p><p><b>Showcase:</b> Included / Not included</p>
        <h3>Sign Off</h3><p>We confirm that the above result is correct.</p>
        <label>{event.club_a_name} Captain:<i/></label><label>{event.club_b_name} Captain:<i/></label><label>Host:<i/></label><label>Date:<i/></label>
      </aside>
    </div>
    <Footer />
  </Page>;
}

// Consumers can share the styles without inserting a layout box before page one.
export function PrintPackStyles(){
  return <style>{`
      @page portraitPack { size:A4 portrait; margin:5mm; }
      @page scoreLandscape { size:A4 landscape; margin:5mm; }
      .rhpp-print-host{display:none}
      @media print {
        html,body { margin:0!important; padding:0!important; min-height:0!important; height:auto!important; background:#fff!important; }
        body { -webkit-print-color-adjust:exact!important; print-color-adjust:exact!important; }
        body.rh-printing-interclub > *:not(.rhpp-print-host){display:none!important}
        body.rh-printing-interclub > .rhpp-print-host{display:block!important;position:static!important;width:auto!important;height:auto!important;margin:0!important;padding:0!important;background:#fff!important;overflow:visible!important}
        body.rh-printing-interclub .rhpp-root{display:block!important;margin:0!important;padding:0!important;width:auto!important;height:auto!important;min-height:0!important;background:#fff!important}
        html:has(body.rh-printing-score-only),body.rh-printing-score-only{width:auto!important;height:auto!important;min-height:0!important;max-height:none!important;margin:0!important;padding:0!important;overflow:visible!important}
        body.rh-printing-score-only > .rhpp-print-host,body.rh-printing-score-only .rhpp-root,body.rh-printing-score-only .rhpp-score-page{page:auto!important}
        body.rh-printing-portrait-only > .rhpp-print-host,body.rh-printing-portrait-only .rhpp-root,body.rh-printing-portrait-only .rhpp-page{page:auto!important}
        body.rh-printing-score-only .rhpp-score-page{width:286mm!important;height:199mm!important;max-width:286mm!important;max-height:199mm!important;margin:0!important;break-before:avoid!important;page-break-before:avoid!important;break-after:avoid!important;page-break-after:avoid!important;overflow:hidden!important}
        body.rh-printing-portrait-only .rhpp-page:first-child{break-before:avoid!important;page-break-before:avoid!important;}
        body.rh-printing-portrait-only .rhpp-page:last-child{break-after:avoid!important;page-break-after:avoid!important;}
        .rhpp-page { break-inside:avoid-page!important; page-break-inside:avoid!important; break-after:page!important; page-break-after:always!important; }
        .rhpp-page:last-child { break-after:auto!important; page-break-after:auto!important; }
        .rhpp-score-page,.rhpp-score-grid,.rhpp-score-bottom,.rhpp-footer { break-inside:avoid!important; page-break-inside:avoid!important; }
      }
      .rhpp-root{font-family:Arial,Helvetica,sans-serif;color:${NAVY};background:#fff}
      .rhpp-page{page:portraitPack;position:relative;width:199mm;height:286mm;max-width:199mm;max-height:286mm;box-sizing:border-box;padding:5mm 6mm 25mm;margin:0;background:#fff;color:${NAVY};overflow:hidden;border:.3mm solid #9fc8e1}.rhpp-score-page{page:scoreLandscape;position:relative;width:286mm;height:199mm;max-width:286mm;max-height:199mm;padding:3mm 4.5mm 15mm;margin:0;box-sizing:border-box;border:.3mm solid #9fc8e1;display:flex;flex-direction:column;overflow:hidden}
      .rhpp-brand{display:flex;align-items:center;min-width:0}.rhpp-brand img{width:52mm;height:auto;object-fit:contain;display:block}.rhpp-brand-small img{width:34mm;height:auto}
      .rhpp-header{height:27mm;display:grid;grid-template-columns:56mm 1fr 31mm;align-items:start;gap:2mm;border-bottom:.45mm solid ${GREEN};padding:1mm 2mm 2.2mm;box-sizing:border-box;margin-bottom:2mm}.rhpp-header-schedule{grid-template-columns:60mm 1fr}.rhpp-header-schedule .rhpp-heading{text-align:right;padding-right:1mm}.rhpp-heading{text-align:center}.rhpp-kicker{font-size:10pt;font-weight:900;letter-spacing:.04em;line-height:1}.rhpp-heading h1{font-size:13pt;line-height:1.02;margin:.7mm 0 0;font-weight:900}.rhpp-heading h2{font-size:9.2pt;line-height:1.05;margin:1mm 0 0;color:#0a64a8;font-weight:800}.rhpp-heading p,.rhpp-score-heading p{font-size:5.8pt;margin:1.2mm 0 0;color:#294b6d;font-weight:600}.rhpp-heading p span,.rhpp-score-heading p span{margin:0 1mm}.rhpp-script-tag{text-align:center;font-family:cursive;font-style:italic;font-weight:800;font-size:9pt;line-height:.9;color:#063c79;padding-top:1mm;transform:rotate(-5deg)}.rhpp-script-tag span{display:block;width:19mm;border-bottom:1.2mm solid #69b92f;transform:rotate(-8deg);margin:1.2mm auto 0}
      .rhpp-score-header{height:26mm;flex:0 0 26mm;border-bottom:.35mm solid #b9d3e4;margin-bottom:1.4mm}.rhpp-score-top{height:16mm;display:grid;grid-template-columns:62mm 1fr 36mm;gap:2mm;align-items:start}.rhpp-score-top>.rhpp-brand img{width:54mm}.rhpp-score-heading{text-align:center}.rhpp-score-heading .rhpp-kicker{font-size:9.5pt}.rhpp-score-heading h1{font-size:14pt;margin:.4mm 0 0;line-height:1}.rhpp-score-heading h2{font-size:8.5pt;color:#0a64a8;margin:.6mm 0 0}.rhpp-score-team-row{height:8mm;display:grid;grid-template-columns:70mm 1fr 70mm;align-items:center;gap:2mm}.rhpp-score-team-row>p{text-align:center;font-size:6.2pt;margin:0;color:#294b6d;font-weight:600}.rhpp-score-team-row>p span{margin:0 1mm}.rhpp-score-team{display:flex;align-items:center;gap:2mm;font-size:8.5pt;font-weight:900;line-height:1.05}.rhpp-score-team img{width:8mm;height:8mm;object-fit:contain;border-radius:50%;background:#fff}.rhpp-score-team-b{justify-content:flex-end;text-align:right}
      .rhpp-footer{position:absolute;left:6mm;right:6mm;bottom:6mm;height:16mm;overflow:hidden}.rhpp-wave{position:absolute;left:0;right:0;top:0;width:100%;height:6mm}.rhpp-footer-row{position:absolute;left:0;right:0;bottom:0;height:9mm;display:grid;grid-template-columns:62mm 1fr 82mm;align-items:center;gap:2mm}.rhpp-footer-powered{display:flex;align-items:center;gap:1.8mm;min-width:0;font-size:7.8pt;font-weight:700;color:#315579;white-space:nowrap}.rhpp-footer-powered .rhpp-brand-small{min-width:0}.rhpp-footer-row .rhpp-brand-small img{width:30mm;height:auto}.rhpp-score-footer{position:absolute!important;left:5mm!important;right:5mm!important;bottom:4mm!important;height:14mm!important;margin:0!important;overflow:hidden!important;break-inside:avoid!important;page-break-inside:avoid!important}.rhpp-score-footer .rhpp-wave{top:0;height:6mm}.rhpp-score-footer .rhpp-footer-row{height:9mm}.rhpp-score-footer .rhpp-brand-small img{width:28mm}.rhpp-footer-tagline{text-align:center;font-size:8pt;font-style:italic;font-weight:800;color:#0b3e79;white-space:nowrap}.rhpp-footer-tagline span{color:${GREEN};margin:0 1mm}.rhpp-footer-right{text-align:right;min-width:0}.rhpp-footer-source{display:block;font-size:5.4pt;color:#35607d;margin-bottom:.8mm}.rhpp-footer-copy{display:block;font-size:7.2pt;font-weight:700;color:#315579;white-space:nowrap}
      .rhpp-score-grid{display:grid;grid-template-columns:10mm repeat(4,minmax(0,1fr));grid-template-rows:5.8mm repeat(12,minmax(0,1fr));width:100%;height:auto;flex:1 1 auto;min-height:0;box-sizing:border-box;border-left:.25mm solid #88abc4;border-top:.25mm solid #88abc4;overflow:hidden}.rhpp-score-grid-head{background:${BLUE};color:#fff;border-right:.25mm solid #d7e7f2;border-bottom:.25mm solid #d7e7f2;display:flex;align-items:center;justify-content:center;font-size:7pt;font-weight:800}.rhpp-score-grid-round-head{font-size:6.5pt}.rhpp-round-number{border-right:.25mm solid #88abc4;border-bottom:.25mm solid #88abc4;display:flex;align-items:center;justify-content:center;text-align:center;font-size:10pt;font-weight:900;background:#eef8fd;min-width:0;min-height:0;overflow:hidden}.rhpp-score-cell{border-right:.25mm solid #88abc4;border-bottom:.25mm solid #88abc4;display:flex;align-items:center;justify-content:center;padding:.35mm .7mm;box-sizing:border-box;min-width:0;min-height:0;overflow:hidden}.rhpp-score-match{width:100%;display:grid;grid-template-columns:minmax(0,1fr) 16mm minmax(0,1fr);align-items:center;gap:.8mm}.rhpp-score-name{font-size:6.8pt;line-height:1.02;min-width:0;max-height:7.8mm;overflow:hidden;display:flex;align-items:center;font-weight:700;overflow-wrap:anywhere}.rhpp-score-name-a{text-align:right;justify-content:flex-end}.rhpp-score-name-b{text-align:left;justify-content:flex-start}.rhpp-score-boxes{display:flex;justify-content:center;align-items:center;gap:.8mm;flex:none}.rhpp-score-boxes span{width:5.2mm;height:5.2mm;border:.4mm solid #52728d;border-radius:.7mm;display:inline-block}.rhpp-score-boxes b{font-size:6.3pt}.rhpp-empty{color:#8399ab;font-style:italic}.rhpp-score-bottom{display:grid;grid-template-columns:1.25fr .95fr;gap:2.5mm;margin-top:1.3mm;height:16mm;flex:0 0 16mm}.rhpp-notes-box,.rhpp-reminders{height:16mm;background:#f1f8fc;border-radius:2mm;padding:1.2mm 2mm;box-sizing:border-box;font-size:5.8pt}.rhpp-notes-box strong,.rhpp-reminders strong{font-size:6.6pt}.rhpp-notes-box i{display:block;border-bottom:.25mm solid #567998;height:2.4mm}.rhpp-reminders ul{margin:.8mm 0 0;padding-left:4mm;line-height:1.25}
      .rhpp-schedule-stack{display:grid;gap:2.2mm}.rhpp-round-block{border:.25mm solid #8ab5d4;border-radius:1mm;overflow:hidden;background:#fff}.rhpp-round-band{height:7mm;background:linear-gradient(90deg,#07558d,#0d4d82);color:#fff;font-size:11pt;font-weight:900;display:flex;align-items:center;padding:0 3mm}.rhpp-court-grid{display:grid;grid-template-columns:1fr 1fr;gap:1.4mm;padding:1.5mm}.rhpp-court-card{border:.3mm solid #63a6d2;border-radius:.6mm;overflow:hidden}.rhpp-court-head{height:5.8mm;background:#d8effc;font-size:7.7pt;font-weight:900;display:flex;align-items:center;justify-content:center}.rhpp-court-body{height:16.5mm;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:.6mm 1mm;box-sizing:border-box;font-size:5.9pt;font-weight:700;line-height:1.14}.rhpp-court-body em{font-style:normal;font-size:5pt;color:#405b72;margin:.3mm 0}
      .rhpp-rest-wrap{margin:0 1.5mm 1.5mm;border:.25mm solid #8ab5d4}.rhpp-rest-title{height:6mm;background:#d8effc;font-size:7.5pt;font-weight:900;display:flex;align-items:center;padding:0 2mm}.rhpp-rest-heads,.rhpp-rest-row{display:grid;grid-template-columns:1fr 1fr}.rhpp-rest-heads strong{height:5.5mm;background:#dff2c9;border:.2mm solid #7eb5d6;display:flex;align-items:center;justify-content:center;font-size:6.4pt}.rhpp-rest-row span{height:4.15mm;border:.2mm solid #bad0df;border-top:0;padding:0 2mm;display:flex;align-items:center;font-size:5.45pt}.rhpp-break{height:7mm;margin:1.5mm;background:#dff2c9;color:#073866;font-size:7.4pt;font-weight:900;display:flex;align-items:center;justify-content:center}.rhpp-page-number{position:absolute;right:6mm;bottom:24mm;font-size:5.5pt;color:#7890a3}
      .rhpp-roster-note{margin:0 0 2.5mm;padding:1.7mm 2.5mm;border:.25mm solid #9fc8e1;background:#eef8fd;border-radius:1.5mm;text-align:center;font-size:7pt;font-weight:800;color:#28506e}.rhpp-host-note{border-color:#e3c474;background:#fff8df;color:#725913}.rhpp-roster-layout{display:grid;grid-template-columns:1fr 1fr;gap:4mm;align-items:start}.rhpp-roster-title{height:16mm;border:.4mm solid;border-radius:2mm 2mm 0 0;display:flex;align-items:center;gap:3mm;padding:1.5mm 3mm;box-sizing:border-box;font-size:13pt}.rhpp-roster-title img{width:12mm;height:12mm;object-fit:contain;border-radius:50%;background:#fff}.rhpp-roster table{width:100%;border-collapse:collapse;font-size:10.2pt;table-layout:fixed}.rhpp-roster th{height:8.5mm;background:${BLUE};color:white;padding:1mm;font-size:9.5pt}.rhpp-roster td{border:.25mm solid #9eb8cb;height:9.5mm;padding:.8mm 1.2mm;line-height:1.1}.rhpp-roster-ranked td:first-child,.rhpp-roster-ranked th:first-child{width:10mm;text-align:center;font-weight:800}.rhpp-roster-ranked th:nth-child(3),.rhpp-roster-ranked td:nth-child(3){width:12mm;text-align:center}.rhpp-roster-ranked th:last-child{width:18mm}.rhpp-roster-alphabetical th:nth-child(2),.rhpp-roster-alphabetical td:nth-child(2){width:18mm;text-align:center}.rhpp-roster-alphabetical th:last-child{width:24mm}.rhpp-check-box-cell{font-size:16pt!important;text-align:center!important;line-height:1!important}.rhpp-reserve-title{height:9.5mm;background:#dde9f0;padding:2mm 2.5mm;box-sizing:border-box;font-size:10pt;font-weight:900;margin-top:3mm;border-radius:1mm 1mm 0 0}.rhpp-reserves td{height:8.5mm!important;font-size:10pt}.rhpp-roster-ranked .rhpp-reserves td:first-child{width:12mm;text-align:center;font-weight:800}.rhpp-reserves-checkin td:nth-child(2){width:18mm;text-align:center}.rhpp-reserves-checkin td:last-child{width:24mm}
      .rhpp-rule-columns{display:grid;grid-template-columns:1fr 1fr;gap:2.2mm}.rhpp-rule-column{display:flex;flex-direction:column;gap:2mm;align-items:stretch}.rhpp-rule{display:grid;grid-template-columns:8mm 1fr;gap:1.5mm;border:.3mm solid #bdd7e8;border-radius:1.5mm;padding:2mm 2.2mm;box-sizing:border-box}.rhpp-rule-number{width:6.5mm;height:6.5mm;border-radius:50%;background:${NAVY};color:#fff;display:flex;align-items:center;justify-content:center;font-size:6.2pt;font-weight:900}.rhpp-rule h3{font-size:7.4pt;margin:0 0 1mm}.rhpp-rule ul{padding-left:3.7mm;margin:0;font-size:6pt;line-height:1.32}.rhpp-etiquette-compact{margin-top:2.5mm;border:.3mm solid #9fc8e1;background:#f4f9fd;border-radius:1.5mm;padding:2mm 2.5mm}.rhpp-etiquette-compact h3{margin:0 0 1.3mm;text-align:center;font-size:7.8pt;color:${NAVY}}.rhpp-etiquette-compact>div{display:grid;grid-template-columns:1fr 1fr;gap:.8mm 3mm}.rhpp-etiquette-compact p{display:grid;grid-template-columns:5mm 1fr;gap:1mm;margin:0;font-size:5.6pt;line-height:1.24;color:#294b6d}.rhpp-etiquette-compact p b{width:4.5mm;height:4.5mm;border-radius:50%;display:flex;align-items:center;justify-content:center;background:${NAVY};color:#fff;font-size:5pt}.rhpp-public-links{min-height:48mm;margin-top:3mm;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3mm}.rhpp-public-card{min-height:48mm;border:.35mm solid #9bbbd3;background:#f4f9fd;border-radius:1.5mm;display:grid;grid-template-columns:38mm minmax(0,1fr);align-items:center;gap:3mm;padding:2mm 3mm;box-sizing:border-box;min-width:0;overflow:hidden}.rhpp-vote-card{border-color:#8fc6a3;background:#f2fbf4}.rhpp-wifi-card{border-color:#a8b9d9;background:#f5f8ff}.rhpp-public-qr{width:36mm;height:36mm;display:flex;align-items:center;justify-content:center;background:#fff;padding:1mm;box-sizing:border-box;border-radius:1mm}.rhpp-qr-image{display:block;width:34mm;height:34mm;object-fit:contain;image-rendering:auto}.rhpp-qr-pending{width:34mm;height:34mm;display:flex;align-items:center;justify-content:center;background:#fff;border:.25mm dashed #9bbbd3;font-size:5pt;color:#5d6d7e;text-align:center}.rhpp-public-card h3{margin:0 0 1mm;color:${NAVY};font-size:7.6pt;line-height:1.15}.rhpp-vote-card h3{color:#087e42}.rhpp-public-card p{margin:.6mm 0;font-size:6.2pt;line-height:1.28;overflow-wrap:anywhere}.rhpp-public-card small{display:block;margin-top:.8mm;font-size:4.5pt;line-height:1.2;color:#5d6d7e;overflow-wrap:anywhere;word-break:break-all}.rhpp-most-important{height:12mm;margin-top:2mm;border:.3mm solid #9fd3b3;background:#eef9ef;border-radius:1.5mm;display:flex;align-items:center;justify-content:center;gap:3mm}.rhpp-most-important strong{color:#098844;font-size:7.4pt}.rhpp-most-important span{font-size:6.2pt;font-weight:700}
      .rhpp-result-layout{display:grid;grid-template-columns:1fr 57mm;gap:3mm}.rhpp-team-score-grid{display:grid;grid-template-columns:1fr 1fr;gap:3mm}.rhpp-team-score-grid>div{height:59mm;border:.35mm solid #bfd5e4;border-top:1.2mm solid;border-radius:2mm;padding:3mm;text-align:center;box-sizing:border-box;background:#f5fbff}.rhpp-team-score-grid>div.b{background:#fff7f7}.rhpp-team-score-grid img{width:15mm;height:15mm;object-fit:contain;display:block;margin:0 auto 1mm}.rhpp-team-score-grid strong{display:block;font-size:8.5pt}.rhpp-team-score-grid b{display:block;font-size:31pt;line-height:1;margin:2mm 0}.rhpp-team-score-grid small{font-size:6pt}.rhpp-result-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:2mm;margin-top:2.5mm}.rhpp-result-stats>div{border:.25mm solid #b7cad8;border-radius:1.5mm;padding:2mm;text-align:center}.rhpp-result-stats b{display:block;font-size:13pt}.rhpp-result-stats span{display:block;font-size:5.5pt}.rhpp-showcase-result{margin-top:3mm;background:#eff9ef;border:.3mm solid #aad7b1;border-radius:2mm;padding:3mm;text-align:center}.rhpp-showcase-result>*{display:block}.rhpp-showcase-result strong{font-size:7pt;color:#087e42}.rhpp-showcase-result b{font-size:8.5pt;margin-top:1mm}.rhpp-showcase-result span,.rhpp-showcase-result small{font-size:5.6pt;margin-top:.7mm}.rhpp-winner{margin-top:4mm;text-align:center;font-size:9pt}.rhpp-signoff{background:#eff8fd;border-radius:2mm;padding:3mm;font-size:6pt}.rhpp-signoff h3{font-size:8pt;margin:0 0 2mm}.rhpp-signoff h3:not(:first-child){margin-top:6mm}.rhpp-signoff p{margin:1.5mm 0}.rhpp-signoff label{display:grid;grid-template-columns:auto 1fr;gap:2mm;margin-top:5mm}.rhpp-signoff i{border-bottom:.25mm solid #7894aa}
      ${matchSlipStyles}
    `}</style>;
}

export default function InterclubPrintPack({ event, tournament, matches=[], participants=[], score, overallScore, showcaseMatch, sections, slipDisplayName, displayUrl='', votingUrl='', wifiSsid='', wifiPassword='' }) {
  if (!event) return null;
  const roundsCount = Math.max(Number(event.planned_rounds || 0), ...matches.filter(m => !m.is_showcase && Number(m.round_number || 0) <= Number(event.planned_rounds || 9999)).map(m => Number(m.round_number || 0)), 1);
  const rounds = Array.from({length:roundsCount},(_,i)=>i+1);
  const playable = matches.filter(m => !m.is_showcase && m.status !== 'not_played' && Number(m.round_number || 0) <= roundsCount);
  const maxCourt = Math.max(Number(event.courts || 0), ...playable.map(m => Number(m.court_number || 0)), 1);
  const courts = Array.from({length:maxCourt},(_,i)=>i+1);
  const lastScheduledById = {};
  playable.forEach(m => {
    [...(m.club_a_participant_ids || []), ...(m.club_b_participant_ids || [])].forEach(id => {
      lastScheduledById[id] = Math.max(Number(lastScheduledById[id] || 0), Number(m.round_number || 0));
    });
  });
  const scorePages = chunk(rounds, 12);
  const schedulePages = chunk(rounds, 2);
  const selected = sections || { score:true, handoverScore:false, schedule:true, roster:true, briefing:true, final:true };
  const handovers = plannedPrintHandovers(participants);
  const hasPlannedHandoverCopy = handovers.length > 0;
  const firstHandoverRound = hasPlannedHandoverCopy ? Math.min(...handovers.map(h => h.effectiveRound)) : null;
  const plannedHandoverPlayable = hasPlannedHandoverCopy ? applyPlannedPrintHandovers(playable, handovers) : playable;

  const handoverSlipSource = hasPlannedHandoverCopy ? applyPlannedPrintHandovers(matches, handovers).map((m,i)=>
    ['completed','draw','retired','forfeit','abandoned','not_played','playing','in_progress'].includes(matches[i].status) ? matches[i] : m) : matches;
  const slipPages = selected.slips ? matchSlipPages(interclubMatchSlips(handoverSlipSource,event.planned_rounds,slipDisplayName)) : [];
  return <div className="rhpp-root">
    <PrintPackStyles />

    {selected.score && scorePages.map((rs,i)=><MasterScorePage key={`score-${i}`} event={event} tournament={tournament} matches={playable} rounds={rs} courts={courts} />)}
    {selected.handoverScore && hasPlannedHandoverCopy && scorePages.map((rs,i)=><MasterScorePage key={`handover-score-${i}`} event={event} tournament={tournament} matches={plannedHandoverPlayable} rounds={rs} courts={courts} title={`Master Score Sheet · Handover from Round ${firstHandoverRound}`} />)}
    {slipPages.map((fixtures,i)=><Page key={'slips-'+i}>
      <StandardHeader event={event} tournament={tournament} title={'Cut-out Match Slips · '+(i+1)+'/'+slipPages.length}/>
      <MatchScoreSlips fixtures={fixtures} compactBrand={<RallyHubBrand small/>} copyLabel={event.event_pack_stale?'Fixtures changed. Check this copy before use.':''}/>
      <Footer/>
    </Page>)}
    {selected.schedule && schedulePages.map((rs,i)=><MasterSchedulePage key={`schedule-${i}`} event={event} tournament={tournament} matches={playable} participants={participants} rounds={rs} lastScheduledById={lastScheduledById} pageIndex={i} totalPages={schedulePages.length} />)}
    {selected.roster && <><TeamRosterPage event={event} tournament={tournament} participants={participants} order="ranked" /><TeamRosterPage event={event} tournament={tournament} participants={participants} order="alphabetical" /></>}
    {selected.briefing && <BriefingPage event={event} tournament={tournament} roundsCount={roundsCount} courtsCount={courts.length} displayUrl={displayUrl} votingUrl={votingUrl} wifiSsid={wifiSsid} wifiPassword={wifiPassword} />}
    {selected.final && ['completed','archived'].includes(event.status) && <FinalResultPage event={event} tournament={tournament} score={score} overallScore={overallScore} showcaseMatch={showcaseMatch} courtsCount={courts.length} roundsCount={roundsCount} />}
  </div>;
}
export {Page, Footer, RallyHubBrand, ScriptTagline, PrintQr, RuleCard, wifiQrValue};
