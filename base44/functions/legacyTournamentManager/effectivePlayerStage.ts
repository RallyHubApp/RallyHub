// Published fixtures progress only after authoritative organiser commencement.
export function effectivePlayerStage(configured: string, state: any): string {
  return configured === 'fixtures' && state?.actualStartedAt && state?.drawPreparedAt ? 'live' : configured;
}
