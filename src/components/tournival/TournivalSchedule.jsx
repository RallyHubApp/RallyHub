import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { base44 } from '@/api/base44Client';

export default function TournivalSchedule({ tournament, isAdmin, rehearsal, onSaved }) {
  const saved = [tournament.event_start_time, tournament.event_end_time];
  const shown = saved.map(time => String(time ?? '').slice(0, 5));
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);
  const [startTime, endTime] = draft?.times ?? shown;
  const editable = isAdmin && !rehearsal && !['Completed', 'Archived', 'Cancelled'].includes(tournament.status);
  const edit = (index, value) => {
    const times = [startTime, endTime];
    times[index] = value;
    setDraft({ times, expected: draft?.expected ?? saved });
    setStatus(null);
  };
  const submit = async e => {
    e.preventDefault();
    if (!editable || saving || !draft) return;
    if (!startTime || !endTime || endTime <= startTime) {
      setStatus({ error: true, text: 'Enter both times. End time must be after start time.' });
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      const { data } = await base44.functions.invoke('legacyTournamentManager', {
        action: 'set_tournival_schedule', tournamentId: tournament.id,
        startTime, endTime, expectedStartTime: draft.expected[0] ?? null, expectedEndTime: draft.expected[1] ?? null
      });
      if (!data?.success) throw new Error(data?.error || 'Could not save event times.');
      onSaved?.({ event_start_time: data.startTime, event_end_time: data.endTime });
      setDraft(null);
      setStatus({ text: 'Event times saved.' });
    } catch (error) {
      setStatus({ error: true, text: error?.response?.data?.error || error.message || 'Could not save event times.' });
    } finally { setSaving(false); }
  };
  return <form className="glass rounded-xl p-5 space-y-3" onSubmit={submit} aria-labelledby="tournival-schedule-title">
    <h3 id="tournival-schedule-title" className="text-sm font-semibold">Event times</h3>
    <p className="text-xs text-muted-foreground">Scheduled times (Dublin time). Saving these does not start the tournament or change what stage players see.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <div><Label htmlFor="tournival-scheduled-start">Scheduled start</Label><Input id="tournival-scheduled-start" type="time" value={startTime} onChange={e => edit(0, e.target.value)} readOnly={!editable} disabled={saving} /></div>
      <div><Label htmlFor="tournival-scheduled-end">Scheduled end</Label><Input id="tournival-scheduled-end" type="time" value={endTime} onChange={e => edit(1, e.target.value)} readOnly={!editable} disabled={saving} /></div>
    </div>
    {editable && <Button type="submit" variant="outline" disabled={saving || (startTime === shown[0] && endTime === shown[1])}>{saving ? 'Saving…' : 'Save event times'}</Button>}
    {rehearsal && <p className="text-xs text-muted-foreground">Rehearsal shows the scheduled event times without editing the live event.</p>}
    {status && <p role={status.error ? 'alert' : 'status'} className={status.error ? 'text-sm text-destructive' : 'text-sm'}>{status.text}</p>}
  </form>;
}
