const MAIL_SECRET_PROPERTY = 'RALLYHUB_MAIL_GATEWAY_SECRET';

function doPost(e) {
  const startedAt=Date.now();
  let correlationId='', gmailEntering=false;
  const trace=(phase)=>gatewayTrace(correlationId,phase,startedAt);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const expected = PropertiesService.getScriptProperties().getProperty(MAIL_SECRET_PROPERTY);
    if (!expected || body.secret !== expected) {
      return jsonResponse({ ok: false, error: 'Unauthorized' }, 403);
    }

    correlationId = String(body.correlationId || '').trim();
    if (correlationId && !/^[a-zA-Z0-9_-]{1,120}$/.test(correlationId)) {
      return jsonResponse({ ok: false, error: 'Invalid correlation id' }, 400);
    }
    const properties = PropertiesService.getScriptProperties();
    const receiptKey = correlationId ? 'outbound_receipt_v1:' + correlationId : '';
    if (body.operation === 'receipt') {
      if (!receiptKey) return jsonResponse({ ok: false, error: 'Correlation id required' }, 400);
      const value = properties.getProperty(receiptKey);
      const saved=value?JSON.parse(value):null;
      return jsonResponse({ ok: true, correlationId, state:saved?.state||'not_found',phase:saved?.phase||'none' }, 200);
    }

    trace('gateway_request_accepted');
    const to = String(body.to || '').trim();
    const subject = String(body.subject || '').trim();
    const textBody = String(body.textBody || '');
    const htmlBody = String(body.htmlBody || '');
    const senderName = String(body.senderName || 'Clare Pickleball').trim();
    const replyTo = String(body.replyTo || Session.getActiveUser().getEmail() || '').trim();

    if (!to || !subject || !textBody) {
      trace('gateway_rejected_before_gmail');
      return jsonResponse({ ok: false, error: 'Missing to, subject or textBody' }, 400);
    }

    // Legacy callers are unchanged; new approved jobs pass a stable attempt id.
    // Once reserved, ambiguity deliberately prevents another provider call.
    if (receiptKey) {
      const lock = LockService.getScriptLock();
      if (!lock.tryLock(2000)) { trace('gateway_lock_refused_before_gmail'); return jsonResponse({ ok: false, error: 'Receipt lock unavailable' }, 503); }
      try {
        const existing = properties.getProperty(receiptKey);
        if (existing) {
          const saved = JSON.parse(existing);
          trace('gateway_receipt_replayed');
          return jsonResponse({ ok: saved.state === 'accepted', correlationId, state: saved.state, phase: saved.phase, sentAt: saved.sentAt }, 200);
        }
        properties.setProperty(receiptKey, JSON.stringify({ state: 'uncertain', phase: 'reserved', reservedAt: new Date().toISOString() }));
      } finally {
        lock.releaseLock();
      }
    }

    if(receiptKey)properties.setProperty(receiptKey,JSON.stringify({state:'uncertain',phase:'gmail_entering'}));
    gmailEntering=true;
    trace('gmail_entering');
    GmailApp.sendEmail(to, subject, textBody, {
      htmlBody: htmlBody || undefined,
      name: senderName,
      replyTo: replyTo || undefined,
    });

    trace('gmail_returned');
    const sentAt = new Date().toISOString();
    if (receiptKey) properties.setProperty(receiptKey, JSON.stringify({ state: 'accepted',phase:'receipt_committed',sentAt }));
    trace('gateway_receipt_committed');
    return jsonResponse({
      ok: true,
      correlationId,
      state: 'accepted',
      ...(correlationId?{}:{sender:Session.getActiveUser().getEmail(),to,subject}),
      sentAt,
    }, 200);
  } catch (err) {
    trace(gmailEntering?'gateway_failed_after_gmail_entry':'gateway_failed_before_gmail');
    return jsonResponse({ ok: false, error: String(err && err.message || err) }, 500);
  }
}

function jsonResponse(payload, statusCode) {
  // Apps Script ContentService does not expose arbitrary HTTP status codes reliably,
  // so callers must inspect payload.ok as well as the HTTP response.
  return ContentService
    .createTextOutput(JSON.stringify({ ...payload, statusCode }))
    .setMimeType(ContentService.MimeType.JSON);
}

function gatewayTrace(correlationId,phase,startedAt){
  if(!/^[a-zA-Z0-9_-]{1,120}$/.test(correlationId||''))return;
  console.info(JSON.stringify({event:'tournival_mail_gateway',correlationId,phase,elapsedMs:Math.max(0,Date.now()-startedAt)}));
}
