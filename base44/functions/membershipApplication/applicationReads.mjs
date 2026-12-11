const checkoutPending = new Set(['pending', 'not_started', 'failed', 'unpaid', 'awaiting_payment', 'payment_pending']);

export function membershipRateLimitSeconds(error, now = Date.now()) {
  const status = Number(error?.response?.status || error?.status || 0);
  const message = String(error?.response?.data?.error || error?.data?.error || error?.message || '');
  if (status !== 429 && !/rate limit|too many requests/i.test(message)) return null;
  const headers = error?.response?.headers ?? error?.headers;
  const raw = headers?.get?.('retry-after') ?? headers?.['retry-after'] ?? headers?.['Retry-After'];
  const headerSeconds = raw == null || raw === '' ? 0
    : Number.isFinite(Number(raw)) ? Number(raw) : (Date.parse(raw) - now) / 1000;
  const seconds = Math.max(0, headerSeconds || 0,
    Number(error?.response?.data?.retryAfterSeconds ?? error?.data?.retryAfterSeconds) || 0,
    Number(/retry after\s+(\d+)\s*s/i.exec(message)?.[1]) || 0);
  return Math.min(86400, Math.max(1, Math.ceil(seconds || 60)));
}

export function membershipReadRateLimitResponse(error) {
  const seconds = membershipRateLimitSeconds(error);
  if (seconds === null) return null;
  return Response.json({ error: 'Base44 is limiting membership reads. Please wait before retrying.', code: 'MEMBERSHIP_READ_RATE_LIMIT', retryAfterSeconds: seconds },
    { status: 429, headers: { 'Retry-After': String(seconds), 'Cache-Control': 'no-store' } });
}

// Fetch only IDs the current club's scoped applications need to show.
export async function readApplicationCheckoutLinks(paymentRecords, scope, applications) {
  const keys = [...new Set(applications
    .filter(app => checkoutPending.has(String(app.payment_status || '').toLowerCase()))
    .map(app => app.payment_record_id).filter(id => typeof id === 'string' && id.trim()))];
  const links = new Map();
  for (let start = 0; start < keys.length; start += 100) {
    const ids = keys.slice(start, start + 100);
    const rows = await paymentRecords.filter({ ...scope, id: { $in: ids } }, '-created_date', ids.length);
    const allowed = new Set(ids);
    for (const row of rows || []) {
      if (allowed.has(row.id) && row.tenant_id === scope.tenant_id && row.club_id === scope.club_id) {
        links.set(row.id, row.provider_checkout_url || '');
      }
    }
  }
  return links;
}
