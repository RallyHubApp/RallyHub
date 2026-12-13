import {compassKnockoutComplete} from '../../shared/tournivalCompass.js';

// Do not publish an unreleased draw or start play from score data alone.
export function effectivePlayerStage(configured: string, state: any): string {
  if (!state?.actualStartedAt || state.status === 'Cancelled') return configured;
  if (configured === 'fixtures' && state.drawPreparedAt) return 'live';
  if (configured !== 'knockout') return configured;
  if(state.knockoutState?.playoffFormat==='compass'&&!compassKnockoutComplete(state.knockoutState))return configured;
  // Referees can confirm both medal matches without rewriting the organiser's
  // separate publication/status setting. Once knockout is already published,
  // confirmed results (not pending referee points) are authoritative.
  const bracket = state.knockoutState?.bracket;
  const confirmed = (stage: string) => Array.isArray(bracket) && bracket.some((match: any) =>
    match.stage === stage && ['A', 'B'].includes(match.result?.winner) &&
    Number.isInteger(match.result.scoreA) && Number.isInteger(match.result.scoreB));
  return confirmed('Final') && confirmed('3rd') ? 'results' : configured;
}
