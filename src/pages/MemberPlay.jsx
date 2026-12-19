import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import GlassCard from '@/components/shared/GlassCard';
import NativeSessionBookingPanel, {useNativeSessionBookingQuery} from '@/components/ccc/NativeSessionBookingPanel';
import MemberSessionsRehearsal from '@/components/ccc/MemberSessionsRehearsal';
import {YellowMemberBookingPlayer} from '@/components/ccc/YellowMemberBooking';
import { directoryCalendarItems, filterDirectoryCalendar, directoryCalendarClubs, nativeSessionCalendarItems } from '@/lib/memberCalendar.mjs';
import { CalendarDays, ChevronLeft, ChevronRight, Download, List, MapPin, Map as MapIcon } from 'lucide-react';
import { getClub } from '@/data/directorySeed';
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png'
});

const normalise = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function formatDate(value, options = {}) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IE', options);
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit' });
}

function responseLabel(status) {
  const value = String(status || '').toLowerCase();
  if (value === 'accepted') return 'Going';
  if (value === 'waiting') return 'Waiting list';
  if (value === 'declined') return 'Declined';
  if (value === 'unanswered') return 'Response needed';
  if (value === 'entered') return 'You’re entered';
  if (value === 'club_event') return null;
  if (value === 'shared_by_club') return 'Shared by your club';
  return value ? value.replaceAll('_', ' ') : null;
}

function findVenue(item, club) {
  if (!club?.venues?.length) return null;
  const haystack = normalise(`${item.venue || ''} ${item.address || ''}`);
  if (!haystack) return null;
  return club.venues.find(venue => {
    const keys = [venue.name, venue.shortName, venue.address, venue.eircode].map(normalise).filter(Boolean);
    return keys.some(key => key.length > 4 && (haystack.includes(key) || key.includes(haystack)));
  }) || null;
}

function enrichItem(item, club) {
  if (item.latitude && item.longitude) return item;
  const venue = findVenue(item, club);
  return venue ? { ...item, latitude: venue.latitude, longitude: venue.longitude, venueMapUrl: venue.mapUrl, matchedVenue: venue } : item;
}

function icsDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcs(value) {
  return String(value || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function calendarContent(items, name = 'RallyHub Calendar') {
  const now = icsDate(new Date().toISOString());
  const events = items.map(item => {
    const start = icsDate(item.start);
    if (!start) return '';
    const fallbackEnd = new Date(new Date(item.start).getTime() + 90 * 60 * 1000).toISOString();
    const end = icsDate(item.end || fallbackEnd);
    return ['BEGIN:VEVENT', `UID:${escapeIcs(item.id)}@rallyhub.ie`, `DTSTAMP:${now}`, `DTSTART:${start}`, `DTEND:${end}`, `SUMMARY:${escapeIcs(item.title)}`, `LOCATION:${escapeIcs([item.venue, item.address].filter(Boolean).join(', '))}`, `DESCRIPTION:${escapeIcs(item.source === 'spond' ? 'Session shown through your club Spond connection.' : item.source === 'shared_event' ? 'Public RallyHub event shared with your club.' : 'RallyHub competition or event.')}`, 'END:VEVENT'].join('\r\n');
  }).filter(Boolean).join('\r\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'PRODID:-//RallyHub//Member Calendar//EN', `X-WR-CALNAME:${escapeIcs(name)}`, events, 'END:VCALENDAR'].join('\r\n');
}

function downloadCalendar(items, filename = 'rallyhub-calendar.ics', name = 'RallyHub Calendar') {
  if (!items.length) return;
  const blob = new Blob([calendarContent(items, name)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function addToCalendar(item) {
  const start = icsDate(item.start);
  if (!start) return;
  downloadCalendar([item], `${String(item.title || 'rallyhub-event').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}.ics`, item.title || 'RallyHub Event');
}

function MonthView({ items, openBooking }) {
  const firstActivity = items[0]?.start ? new Date(items[0].start) : new Date();
  const [cursor, setCursor] = useState(new Date(firstActivity.getFullYear(), firstActivity.getMonth(), 1));
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const mondayStart = (new Date(year, month, 1).getDay() + 6) % 7;
  const cells = Array.from({ length: mondayStart + daysInMonth }, (_, index) => index < mondayStart ? null : index - mondayStart + 1);
  while (cells.length % 7) cells.push(null);
  const byDay = new Map();
  items.forEach(item => {
    const d = new Date(item.start);
    if (item.startDay && item.endDay) {
      const prefix = String(year) + '-' + String(month + 1).padStart(2, '0') + '-';
      for (let day = 1; day <= daysInMonth; day++) {
        const key = prefix + String(day).padStart(2, '0');
        if (item.startDay <= key && item.endDay >= key) byDay.set(day, [...(byDay.get(day) || []), item]);
      }
    } else if (d.getFullYear() === year && d.getMonth() === month) {
      const day = d.getDate();
      byDay.set(day, [...(byDay.get(day) || []), item]);
    }
  });
  return (
    <GlassCard className="overflow-hidden p-0">
      <div className="flex items-center justify-between p-4 border-b border-border">
        <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => setCursor(new Date(year, month - 1, 1))}><ChevronLeft className="w-4 h-4" /></Button>
        <p className="font-bold">{cursor.toLocaleDateString('en-IE', { month: 'long', year: 'numeric' })}</p>
        <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => setCursor(new Date(year, month + 1, 1))}><ChevronRight className="w-4 h-4" /></Button>
      </div>
      <div className="grid grid-cols-7 border-b border-border bg-secondary/20">
        {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day => <div key={day} className="py-2 text-center text-[10px] font-semibold text-muted-foreground">{day}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((day, index) => {
          const dayItems = day ? byDay.get(day) || [] : [];
          return (
            <div key={`${day || 'blank'}-${index}`} className="min-h-20 sm:min-h-24 border-r border-b border-border last:border-r-0 p-1.5 sm:p-2">
              {day && <><p className="text-xs font-semibold">{day}</p><div className="mt-1 space-y-1">{dayItems.slice(0, 2).map(item => item.bookingAnchor?<button key={item.id} type="button" title={item.title} onClick={()=>openBooking(item.bookingAnchor)} className="block min-h-11 w-full truncate rounded-md bg-primary/10 px-1 text-left text-xs font-semibold text-primary" aria-label={'Open booking for '+item.title}>{item.title}</button>:<div key={item.id} title={item.title} className={`rounded-md px-1.5 py-1 text-[9px] sm:text-[10px] font-semibold truncate ${['club_event','shared_event'].includes(item.source)?'bg-primary text-primary-foreground ring-1 ring-primary/30':'bg-primary/10 text-primary'}`} >{!item.allDay && formatTime(item.start)} {item.title}</div>)}{dayItems.length > 2 && <p className="text-[9px] text-muted-foreground">+{dayItems.length - 2} more</p>}</div></>}
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}

export default function MemberPlay(props) {
  if(import.meta.env.DEV && props.rehearsalClient) {
    return <main className="mx-auto max-w-6xl space-y-3 p-4"><h1 className="text-2xl font-bold">Play &amp; Calendar</h1>
      <MemberSessionsRehearsal client={props.rehearsalClient} role="member"/></main>;
  }
  if(import.meta.env.DEV && typeof window!=='undefined'){
    const q=new URLSearchParams(location.search);
    if(q.has('booking-rehearsal'))return <YellowMemberBookingPlayer room={q.get('booking-rehearsal')} personId={q.get('player')} Calendar={MemberCalendar}/>;
  }
  return <MemberCalendar {...props}/>;
}

const practiceDirectory=[{id:'sample-public-event',title:'Practice Directory Open Day',start:'2027-01-03T11:00:00Z',startDay:'2027-01-03',endDay:'2027-01-03',organiserId:'practice-directory',organiser:'Practice organiser',source:'directory'}];
function MemberCalendar({ previewData = null, practiceBooking = null }) {
  const [view, setView] = useState('schedule');
  const [scope, setScope] = useState('club');
  const [organiser, setOrganiser] = useState('');
  const [day, setDay] = useState('');
  const isDirectory = scope === 'directory';
  const { data: fetchedPlay = null, isLoading, error } = useQuery({
    queryKey: ['member-portal-play'],
    queryFn: async () => {
      const res = await base44.functions.invoke('memberPortal', { action: 'play' });
      if (res.data?.error) throw new Error(res.data.error);
      return res.data?.play || null;
    },
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    enabled: !previewData && !isDirectory,
  });
  const directory = useQuery({
    queryKey: ['public-events-v2'],
    queryFn: async () => {
      const res = await base44.functions.invoke('publicEvents', { action: 'list' });
      if (res.data?.error) throw new Error(res.data.error);
      return res.data?.events || [];
    },
    enabled: isDirectory&&!practiceBooking,
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  const play = previewData || fetchedPlay;
  const liveBooking=!previewData&&play?.nativeSessionBooking?.enabled===true?play.nativeSessionBooking:null;
  const native=practiceBooking||liveBooking;
  const scoped=!!(native?.tenantId&&native?.clubId&&native?.viewerId);
  const bookingQuery=useNativeSessionBookingQuery({...native,role:'member',enabled:scoped&&!isDirectory});
  const nativeItems=useMemo(()=>bookingQuery.isError?[]:nativeSessionCalendarItems(bookingQuery.data),[bookingQuery.data,bookingQuery.isError]);
  const {refetch:refreshBooking}=bookingQuery;
  useEffect(()=>{
   if(!isDirectory&&practiceBooking?.subscribe)return practiceBooking.subscribe(()=>{void refreshBooking({cancelRefetch:false});});
  },[isDirectory,practiceBooking?.subscribe,refreshBooking]);
  const [focusBooking,setFocusBooking]=useState(null);
  function openBooking(anchor){
   if(isDirectory||!nativeItems.some(item=>item.bookingAnchor===anchor))return;
   const node=document.getElementById(anchor);
   if(!node)return;
   setFocusBooking(anchor);
   node.focus({preventScroll:true});node.scrollIntoView({block:'start'});
  }
  useEffect(()=>{
   if(isDirectory||!bookingQuery.isSuccess)return;
   const anchor=location.hash.slice(1);
   if(nativeItems.some(item=>item.bookingAnchor===anchor)){
    const node=document.getElementById(anchor);
    if(node){node.focus({preventScroll:true});node.scrollIntoView({block:'start'});setFocusBooking(anchor);}
   }
  },[bookingQuery.isSuccess,isDirectory]);
  const directoryClub = play?.club?.slug ? getClub(play.club.slug) : null;
  const clubItems = useMemo(() => (play?.items || []).map(item => enrichItem(item, directoryClub)), [play?.items, directoryClub]);
  const publicItems = useMemo(() => practiceBooking?practiceDirectory:directoryCalendarItems(directory.data), [directory.data,practiceBooking]);
  const organisers = useMemo(() => directoryCalendarClubs(publicItems), [publicItems]);
  const items = isDirectory ? filterDirectoryCalendar(publicItems, organiser, day) : [...clubItems,...nativeItems].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
  const exportableItems=clubItems.filter(item=>item.source!=='native_member_session');
  const mapItems = items.filter(item => item.latitude != null && item.longitude != null && Number.isFinite(Number(item.latitude)) && Number.isFinite(Number(item.longitude)));
  const mapCenter = /** @type {[number,number]} */ (mapItems.length ? [Number(mapItems[0].latitude), Number(mapItems[0].longitude)] : [53.35, -7.75]);

  const loading = isDirectory ? directory.isLoading : isLoading;
  const failure = isDirectory ? directory.error : error;

  return (
    <div className="space-y-4 sm:space-y-6 pb-20 lg:pb-0 max-w-6xl mx-auto">
      <div>
        <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">{play?.club?.name || 'RallyHub'}</p>
        <h1 className="text-2xl sm:text-3xl font-black mt-1">Calendar</h1>
        <p className="text-sm text-muted-foreground mt-1">See what’s on at your club, or browse published events across the RallyHub Directory.</p>
        {!isDirectory && <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" disabled={isDirectory || !!practiceBooking || !exportableItems.length} onClick={() => downloadCalendar(exportableItems, 'rallyhub-calendar.ics', `${play?.club?.name || 'RallyHub'} Calendar`)}><Download className="w-3.5 h-3.5" /> Connect / export calendar</Button>
          <span className="text-[11px] text-muted-foreground">Works with Apple Calendar, Google Calendar, Outlook and other calendar apps that import .ics files.</span>
        </div>}
      </div>

      <div className="flex flex-wrap gap-2" id="calendar-source" role="group" aria-label="Calendar source">
        <Button type="button" variant={isDirectory ? 'outline' : 'default'} aria-pressed={!isDirectory} onClick={() => setScope('club')}>My Club</Button>
        <Button type="button" variant={isDirectory ? 'default' : 'outline'} aria-pressed={isDirectory} onClick={() => { if (isDirectory&&!practiceBooking) directory.refetch(); else setScope('directory'); }}>Directory Events</Button>
      </div>
      {isDirectory && <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">Club / organiser
          <select className="min-h-10 rounded-lg border border-border bg-background px-2" value={organiser} onChange={event => setOrganiser(event.target.value)}>
            <option value="">All clubs and organisers</option>
            {organisers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Event date
          <input type="date" className="min-h-10 rounded-lg border border-border bg-background px-2" value={day} onChange={event => { setDay(event.target.value); setView('schedule'); }} />
        </label>
        {(organiser || day) && <Button variant="ghost" onClick={() => { setOrganiser(''); setDay(''); }}>Clear filters</Button>}
      </div>}

      {loading && <div role="status" className="glass rounded-xl p-6 text-sm text-muted-foreground">Loading your calendar…</div>}
      {failure && <div role="alert" className="glass rounded-xl p-6 text-sm text-destructive">Could not load this calendar. {isDirectory && <Button variant="outline" onClick={() => directory.refetch()}>Retry</Button>}</div>}

      <div className="grid grid-cols-3 gap-2 rounded-xl bg-secondary/40 p-1">
        {(/** @type {[string,import('lucide-react').LucideIcon,string][]} */ ([
          ['schedule', List, 'Schedule'], ['month', CalendarDays, 'Month'], ['map', MapIcon, 'Map']
        ])).map(([key, Icon, label]) => (
          <button key={key} onClick={() => setView(key)} className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs font-semibold transition-colors ${view === key ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground'}`}>
            <Icon className="w-4 h-4" />{label}
          </button>
        ))}
      </div>

      {!isDirectory && play?.spond?.status === 'connected' && (
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground">
          Spond connected to <span className="font-semibold text-foreground">{play.spond.connection?.group_name || 'your club group'}</span>. Only sessions where your Spond identity appears in that event’s invitation/response data are shown.
        </div>
      )}

      {!isDirectory && play?.spond?.status === 'identity_not_matched' && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-500/5 p-3 text-xs text-muted-foreground">RallyHub has not safely matched your Spond identity yet, so no Spond sessions are shown. This prevents unrelated club sessions being exposed.</div>
      )}

      {!loading && !failure && view === 'schedule' && (
        <div className="space-y-3">
          {items.length === 0 && <GlassCard className="text-center py-10"><CalendarDays className="w-8 h-8 mx-auto text-muted-foreground mb-2" /><p className="font-semibold">Nothing upcoming yet</p><p className="text-xs text-muted-foreground mt-1">{isDirectory ? 'No published events match these filters.' : 'Published club events, invited sessions and entered competitions will appear here.'}</p></GlassCard>}
          {items.map(item => (
            <GlassCard key={item.id} role={item.bookingAnchor?'group':undefined} aria-label={item.bookingAnchor?'Calendar item: '+item.title:undefined} className={`p-4 sm:p-5 ${item.source==='club_event'?'border-primary/30 ring-1 ring-primary/10':''}`}>
              <div className="flex items-start gap-3 sm:gap-4">
                <div className="w-12 h-14 rounded-xl bg-primary/10 flex flex-col items-center justify-center shrink-0">
                  <span className="text-[9px] uppercase text-muted-foreground">{formatDate(item.start, { month: 'short' })}</span>
                  <span className="text-xl font-black text-primary leading-none">{new Date(item.start).getDate()}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><h2 className="font-bold truncate">{item.title}</h2><p className="text-xs text-muted-foreground mt-1">{practiceBooking&&item.bookingAnchor?'Practice clock':formatDate(item.start, { weekday: 'short', day: 'numeric', month: 'short' })}{!item.allDay && ' · ' + formatTime(item.start)}{item.end ? `–${formatTime(item.end)}` : ''}</p></div>
                    <Badge variant={['club_event','shared_event'].includes(item.source)?'default':'outline'} className="text-[9px] shrink-0">{item.source==='native_member_session'?'Member session':item.source==='directory'?'Directory event':item.source==='club_event'?'Club event':item.source==='shared_event'?'Shared event':item.source === 'spond' ? 'Spond' : 'RallyHub'}</Badge>
                  </div>
                  {item.organiser && <p className="mt-1 text-xs text-muted-foreground">{item.organiser}</p>}
                  {item.eventStatus && <Badge variant="outline" className="mt-2 capitalize">{item.eventStatus}</Badge>}
                  {(item.venue || item.address) && <p className="text-xs text-muted-foreground mt-2 flex items-start gap-1.5"><MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0" />{item.venue || item.address}</p>}
                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    {(item.bookingAnchor?item.response_status:responseLabel(item.response_status)) && <Badge className="bg-primary/15 text-primary text-xs">{item.bookingAnchor?item.response_status:responseLabel(item.response_status)}</Badge>}
                    {!isDirectory&&!practiceBooking&&!item.bookingAnchor && <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={() => addToCalendar(item)}><Download className="w-3.5 h-3.5" /> Add to calendar</Button>}
                    {!isDirectory&&item.bookingAnchor&&<a href={'#'+item.bookingAnchor} aria-label={'Open booking for '+item.title}
                      onClick={event=>{event.preventDefault();history.replaceState(history.state,'','#'+item.bookingAnchor);openBooking(item.bookingAnchor);}}
                      className="inline-flex min-h-11 items-center rounded-md border border-primary px-3 text-sm font-semibold">Open booking</a>}
                    {item.venueMapUrl && <a href={item.venueMapUrl} target="_blank" rel="noreferrer"><Button variant="ghost" size="sm" className="h-8 text-xs">Directions</Button></a>}
                    {item.player_link_url && <a href={item.player_link_url}><Button size="sm" className="h-8 text-xs">Open Player Link</Button></a>}
                    {item.public_event_url && <a href={item.public_event_url} target="_blank" rel="noreferrer"><Button variant="ghost" size="sm" className="h-8 text-xs">View public event</Button></a>}
                  </div>
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      {!loading && !failure && view === 'month' && <MonthView key={scope + day} items={items} openBooking={openBooking} />}

      {!isDirectory&&scoped&&<div id="my-session-bookings" className="scroll-mt-24">
        {focusBooking&&<a className="inline-flex min-h-11 items-center text-sm font-semibold text-primary" href="#calendar-source">Back to calendar</a>}
        <NativeSessionBookingPanel {...native} subscribe={undefined} role="member" calendarControlled calendarQuery={bookingQuery}/>
      </div>}

      {!loading && !failure && view === 'map' && (
        <GlassCard className="p-0 overflow-hidden">
          {mapItems.length ? (
            <MapContainer center={mapCenter} zoom={9} scrollWheelZoom className="h-[58vh] min-h-[420px] w-full">
              <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              {mapItems.map(item => (
                <Marker key={item.id} position={[Number(item.latitude), Number(item.longitude)]}>
                  <Popup><div className="text-sm"><strong>{item.title}</strong><br />{practiceBooking&&item.bookingAnchor?'Practice clock':formatDate(item.start, { weekday: 'short', day: 'numeric', month: 'short' })} · {formatTime(item.start)}<br />{item.venue || item.address || ''}</div></Popup>
                </Marker>
              ))}
            </MapContainer>
          ) : (
            <div className="py-12 px-5 text-center"><MapPin className="w-8 h-8 mx-auto text-muted-foreground mb-2" /><p className="font-semibold">No mapped activity yet</p><p className="text-xs text-muted-foreground mt-1">Events with a recognised venue will appear here.</p></div>
          )}
        </GlassCard>
      )}
    </div>
  );
}
