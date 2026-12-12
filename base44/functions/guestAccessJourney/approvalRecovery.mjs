// Service-role reads must not return anything unless the ID and scope match.
export async function scopedBookingRecord(table, id, scope) {
  try {
    const row = await table.get(id);
    return row?.id === id && Object.entries(scope).every(([key, value]) => row[key] === value) ? row : null;
  } catch (error) {
    if (Number(error?.response?.status || error?.status || 0) === 404) return null;
    throw error;
  }
}

export function bookingApprovalRateLimitResponse(error, now = Date.now()) {
  const status = Number(error?.response?.status || error?.status || 0);
  const message = String(error?.response?.data?.error || error?.data?.error || error?.message || '');
  if (status !== 429 && !/rate limit|too many requests/i.test(message)) return null;
  const headers = error?.response?.headers ?? error?.headers;
  const raw = headers?.get?.('retry-after') ?? headers?.['retry-after'] ?? headers?.['Retry-After'];
  const header = raw == null || raw === '' ? 0
    : Number.isFinite(Number(raw)) ? Number(raw) : (Date.parse(raw) - now) / 1000;
  const seconds = Math.min(86400, Math.max(1, Math.ceil(Math.max(header || 0,
    Number(error?.response?.data?.retryAfterSeconds ?? error?.data?.retryAfterSeconds) || 0,
    Number(/retry after\s+(\d+)\s*s/i.exec(message)?.[1]) || 0) || 60)));
  return Response.json({error:'Booking service rate limit reached.',code:'BOOKING_RATE_LIMIT',retryAfterSeconds:seconds},
    {status:429,headers:{'Retry-After':String(seconds),'Cache-Control':'no-store'}});
}

export function bookingApprovalProjection(row, link) {
  return {
    id:row.id,status:row.status,approvedAt:row.approved_at||'',
    approvedSessionLinkId:row.approved_session_link_id||'',approvedSessionDate:link?.session_date||'',
    ...(link ? {sessionId:row.preferred_session_key||'',venueName:link.venue_name||'',
      day:link.weekday||'',start:link.start_time||'',end:link.end_time||'',
      amount:link.fee_amount??null,paymentMethod:link.payment_method||''} : {}),
  };
}
