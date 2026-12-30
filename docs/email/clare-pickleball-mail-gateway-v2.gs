// Clare Pickleball tenant gateway, v2. Deploy as the ClarePB2025 Google account only.
const MAIL_SECRET_PROPERTY = 'RALLYHUB_MAIL_GATEWAY_SECRET';
const PRIMARY = 'clarepb2025@gmail.com';
const ALLOWED_SENDERS = [PRIMARY, 'info@clarepickleball.ie', 'brian@clarepickleball.ie'];

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const expected = PropertiesService.getScriptProperties().getProperty(MAIL_SECRET_PROPERTY);
    if (!expected || body.secret !== expected) return jsonResponse({ok:false,error:'Unauthorized'},403);
    const to = String(body.to || '').trim(), subject = String(body.subject || '').trim();
    const textBody = String(body.textBody || ''), htmlBody = String(body.htmlBody || '');
    const senderName = String(body.senderName || 'Clare Pickleball').trim();
    const senderEmail = String(body.senderEmail || PRIMARY).trim().toLowerCase();
    const replyTo = String(body.replyTo || senderEmail).trim();
    const effective = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
    if (effective !== PRIMARY) return jsonResponse({ok:false,error:'Wrong gateway account'},403);
    if (!ALLOWED_SENDERS.includes(senderEmail)) return jsonResponse({ok:false,error:'Sender not allowed'},403);
    const aliases = GmailApp.getAliases().map(x => String(x).toLowerCase());
    if (senderEmail !== PRIMARY && !aliases.includes(senderEmail))
      return jsonResponse({ok:false,error:'Sender alias is not verified'},409);
    if (body.action === 'verify_sender') return jsonResponse({ok:true,verified:true,sender_email:senderEmail},200);
    if (!to || !subject || !textBody) return jsonResponse({ok:false,error:'Missing to, subject or textBody'},400);
    const options = {htmlBody:htmlBody || undefined, name:senderName, replyTo:replyTo || undefined};
    if (senderEmail !== PRIMARY) options.from = senderEmail;
    GmailApp.sendEmail(to,subject,textBody,options);
    return jsonResponse({ok:true,sender_email:senderEmail,to,subject,sentAt:new Date().toISOString()},200);
  } catch (err) {
    return jsonResponse({ok:false,error:String(err && err.message || err)},500);
  }
}
function jsonResponse(payload,statusCode) {
  return ContentService.createTextOutput(JSON.stringify({...payload,statusCode}))
    .setMimeType(ContentService.MimeType.JSON);
}
