type TournamentSchedule = { id: string; tenant_id: string; format: string; status: string; event_start_time?: string | null; event_end_time?: string | null };
type ScheduleRequest = { rehearsal?: unknown; startTime?: unknown; endTime?: unknown; expectedStartTime?: unknown; expectedEndTime?: unknown };

export async function saveTournivalSchedule(
  tournaments: { updateMany: (filter: any, changes: any) => Promise<{ updated: number }> },
  tournament: TournamentSchedule,
  input: ScheduleRequest,
) {
  const fail = (status: number, error: string) => ({ status, body: { success: false as const, error } });
  if (String(tournament.format).toLowerCase() !== 'tournival') return fail(400, 'Not a Tournival event.');
  if (input.rehearsal === true || ['Completed', 'Archived', 'Cancelled'].includes(tournament.status)) return fail(409, 'Event times cannot be changed here.');
  const { startTime, endTime } = input;
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (typeof startTime !== 'string' || typeof endTime !== 'string' || !clock.test(startTime) || !clock.test(endTime) || endTime <= startTime) {
    return fail(400, 'Enter both times. End time must be after start time.');
  }
  const priorStart = tournament.event_start_time ?? null, priorEnd = tournament.event_end_time ?? null;
  const conflict = () => fail(409, 'Event times changed elsewhere. Refresh before saving again.');
  if (input.expectedStartTime !== priorStart || input.expectedEndTime !== priorEnd) return conflict();
  if (startTime !== priorStart || endTime !== priorEnd) {
    const result = await tournaments.updateMany({
      id: tournament.id, tenant_id: tournament.tenant_id, status: tournament.status,
      event_start_time: priorStart, event_end_time: priorEnd
    }, { $set: { event_start_time: startTime, event_end_time: endTime } });
    if (result.updated !== 1) return conflict();
  }
  return { status: 200, body: { success: true as const, startTime, endTime } };
}
