const dateKey = value => String(value || '').match(/^\d{4}-\d{2}-\d{2}/)?.[0] || '';
const time = value => String(value || '').match(/^\d\d:\d\d/)?.[0] || '';
const coordinate = value => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);

export function directoryCalendarItems(events = []) {
  return events.flatMap(event => {
    const startDay = dateKey(event.start_date);
    if (!startDay || !event.id || event.status === 'Archived') return [];
    const endDay = dateKey(event.end_date) || startDay;
    const startTime = time(event.event_start_time);
    const endTime = time(event.event_end_time);
    const host = event.host;
    const slug = event.event_slug;
    return [{
      id: 'directory:' + event.id, title: event.name, source: 'directory',
      start: startDay + 'T' + (startTime || '12:00') + ':00',
      end: endTime ? endDay + 'T' + endTime + ':00' : null,
      startDay, endDay, allDay: !startTime,
      venue: event.location, latitude: coordinate(event.event_latitude), longitude: coordinate(event.event_longitude),
      organiser: host?.name || 'Event organiser not listed', organiserId: String(host?.id || event.host_club_id || ''),
      eventStatus: ['cancelled','postponed'].includes(String(event.event_status_override || event.status || '').toLowerCase()) ? String(event.event_status_override || event.status).toLowerCase() : '',
      public_event_url: slug ? '/events/' + encodeURIComponent(slug) : null,
    }];
  }).sort((a,b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
}
export function directoryCalendarClubs(items) {
  return [...new Map(items.filter(i => i.organiserId).map(i => [i.organiserId, i.organiser])).entries()]
    .sort((a,b) => a[1].localeCompare(b[1], 'en-IE'));
}
export function filterDirectoryCalendar(items, organiser, day) {
  return items.filter(i => (!organiser || i.organiserId === organiser) && (!day || (i.startDay <= day && i.endDay >= day)));
}
