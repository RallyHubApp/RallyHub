import React from 'react';

// Only render inside an already-authorised host screen. Caller capabilities
// must match controls that this link actually shows, not the event defaults.
export default function DelegatedHostHelp({ mode, rehearsal = false, controls = {} }) {
  const { sharedTimer = false, servingTie = false, pause = false, endEarly = false,
    referee = false, scorer = false, scorePerCourt = true, refreshLabel = '', podium = false, playerLink = false, courtLabel = 'court' } = controls;
  const timed = mode === 'timed' || (mode === 'social' && sharedTimer);
  const target = mode === 'points';
  return (
    <details className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
      <summary className="min-h-10 cursor-pointer py-2 text-sm font-semibold"><span>Host help</span>
        {mode === 'social' && <span className="mt-1 block font-normal">Set up the event, check the draw, then run and score the rounds. Tap for the full guide.</span>}
      </summary>
      <div className="space-y-2 pb-2 text-sm leading-relaxed">
        <p><strong>{rehearsal ? 'Yellow rehearsal.' : 'Live competition.'}</strong> {rehearsal ? 'Practise here; do not use this link to run the real event.' : 'Score changes here count towards the competition.'}</p>
        {scorer ? <ol className="list-decimal space-y-2 pl-5">
          <li>Check the match and team names. Start or take control only if you’re scoring this court.</li>
          <li>Use the score buttons for the team that won the point. Check the displayed score before confirming. {target && 'Play to 11, win by one.'}</li>
          <li>Confirm the result once, then return to the host screen. If a number is wrong after confirming, tell the lead host rather than entering the result again.</li>
        </ol> : <ol className="list-decimal space-y-2 pl-5">
          {mode === 'social' && <li><strong>Set up the event:</strong> Add the players, choose the courts, scoring format and number of qualifying games, and check the time estimate. Continue to Seed Order. Save the original seeds or continue without them, then review the court cards and bench before live scoring.</li>}
          {mode === 'social' && <li><strong>Import names from Excel:</strong> Download the template in Event Setup or use your own .xlsx file. Put 8–16 different names in column A of the first sheet. Enter one full display name per row, e.g. Alex Murphy, not first and last names in separate columns. A Name heading is optional.</li>}
          <li><strong>Before play:</strong> Check the current round, the {courtLabel} and all four names. Call players up and give them time to reach their court.
            {sharedTimer && ' When all active courts are ready, start the shared timer once. Use the hall announcement or PA so everyone hears the start and the whistle.'}</li>
          {pause && <li><strong>Pause:</strong> If play must stop, use Pause and tell the courts. Resume only once everyone is ready.</li>}
          {endEarly && <li><strong>End a timed round early:</strong> Only do this if all courts have been told to stop. Use the scores as they stood when play stopped.</li>}
          <li><strong>{scorePerCourt ? 'Save the score on each '+courtLabel+':' : 'Enter each court’s score, then save the wave:'}</strong> {target ? 'Play to 11, win by one. Enter the actual finishing score.' : timed ? 'At the whistle, stop play and enter the actual score.' : 'Follow this round’s scoring format and enter the actual score.'}
            {timed && servingTie && ' If it was tied at the whistle, choose the team that was serving. Keep the score tied; do not add a point.'}
            {referee && ' If using referee scoring, open the referee controls for that match, enter points there and confirm the result once. Avoid entering the same result on a second screen.'}</li>
          <li><strong>Before moving on:</strong> Check the saved scores. If a number is wrong, correct it before advancing if this link offers that control; otherwise ask the lead host. For knockouts, score the fixtures shown, in order, and check that all required results are saved.</li>
          {(podium || playerLink) && <li><strong>Results:</strong> {podium && 'Check the podium after the final results are saved. '}{playerLink && 'The player link is for viewing fixtures and scores, not entering them.'}</li>}
        </ol>}
        <p><strong>Weak Wi-Fi?</strong> Keep a paper note of the score. Tap Save once and check that the confirmed score appears. If it is unclear, {refreshLabel ? 'use '+refreshLabel : 'reopen the same host link'} and check the recorded score before trying again. Don’t repeatedly tap or reset the competition. Ask the lead host if the score still cannot be confirmed.</p>
      </div>
    </details>
  );
}

