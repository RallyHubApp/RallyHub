const MAIL_SECRET_PROPERTY = 'RALLYHUB_MAIL_GATEWAY_SECRET';

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const expected = PropertiesService.getScriptProperties().getProperty(MAIL_SECRET_PROPERTY);
    if (!expected || body.secret !== expected) {
      return jsonResponse({ ok: false, error: 'Unauthorized' }, 403);
    }

    const correlationId = String(body.correlationId || '').trim();
    if (correlationId && !/^[a-zA-Z0-9_-]{1,120}$/.test(correlationId)) {
      return jsonResponse({ ok: false, error: 'Invalid correlation id' }, 400);
    }
    const properties = PropertiesService.getScriptProperties();
    const receiptKey = correlationId ? 'outbound_receipt_v1:' + correlationId : '';
    if (body.operation === 'receipt') {
      if (!receiptKey) return jsonResponse({ ok: false, error: 'Correlation id required' }, 400);
      const value = properties.getProperty(receiptKey);
      return jsonResponse({ ok: true, correlationId, state: value ? JSON.parse(value).state : 'not_found' }, 200);
    }

    const to = String(body.to || '').trim();
    const subject = String(body.subject || '').trim();
    const textBody = String(body.textBody || '');
    const htmlBody = String(body.htmlBody || '');
    const senderName = String(body.senderName || 'Clare Pickleball').trim();
    const replyTo = String(body.replyTo || Session.getActiveUser().getEmail() || '').trim();

    if (!to || !subject || !textBody) {
      return jsonResponse({ ok: false, error: 'Missing to, subject or textBody' }, 400);
    }

    // Legacy callers are unchanged; new approved jobs pass a stable attempt id.
    // Once reserved, ambiguity deliberately prevents another provider call.
    if (receiptKey) {
      const lock = LockService.getScriptLock();
      if (!lock.tryLock(2000)) return jsonResponse({ ok: false, error: 'Receipt lock unavailable' }, 503);
      try {
        const existing = properties.getProperty(receiptKey);
        if (existing) {
          const saved = JSON.parse(existing);
          return jsonResponse({ ok: saved.state === 'accepted', correlationId, state: saved.state, sentAt: saved.sentAt }, 200);
        }
        properties.setProperty(receiptKey, JSON.stringify({ state: 'uncertain', reservedAt: new Date().toISOString() }));
      } finally {
        lock.releaseLock();
      }
    }

    GmailApp.sendEmail(to, subject, textBody, {
      htmlBody: htmlBody || undefined,
      name: senderName,
      replyTo: replyTo || undefined,
    });

    const sentAt = new Date().toISOString();
    if (receiptKey) properties.setProperty(receiptKey, JSON.stringify({ state: 'accepted', sentAt }));
    return jsonResponse({
      ok: true,
      correlationId,
      state: 'accepted',
      sender: Session.getActiveUser().getEmail(),
      to,
      subject,
      sentAt,
    }, 200);
  } catch (err) {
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
