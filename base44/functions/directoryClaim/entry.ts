import { directoryBusyResponse, directoryRetryAfter } from '../../shared/directoryRateLimit.ts';
import { pendingDirectoryApprovals } from './directoryApprovalReads.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.29';
import { authorisedDirectorySuperAdmin } from '../../shared/directorySuperAdmin.ts';
import { directoryVerificationIndex } from './contactIndex.ts';
import { geocodeDirectoryVenue } from './geocode.ts';
import { rallyHubEmailShellUsingTemplate } from '../../shared/rallyHubPlatformEmail.ts';
import { sendWithConfiguredEmailTransport } from './emailRouter.ts';

function normaliseEmail(value = '') {
  return String(value || '').trim().toLowerCase();
}

function normaliseName(value = '') {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function phoneDigits(value = '') {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  return digits;
}

function phoneLooksSame(a = '', b = '') {
  const aa = phoneDigits(a);
  const bb = phoneDigits(b);
  if (!aa || !bb) return false;
  if (aa === bb) return true;
  const tail = Math.min(9, aa.length, bb.length);
  return tail >= 8 && aa.slice(-tail) === bb.slice(-tail);
}

const NON_PERSON_NAME_WORDS = new Set([
  'chair', 'chairperson', 'chairman', 'chairwoman', 'secretary', 'treasurer',
  'organiser', 'organizer', 'owner', 'admin', 'administrator', 'committee',
  'club', 'pickleball', 'contact', 'manager', 'captain', 'team'
]);

function looksLikePersonalFullName(value = '') {
  const raw = String(value || '').trim();
  const normalised = normaliseName(raw);
  const parts = normalised.split(' ').filter(Boolean);
  if (parts.length < 2) return false;
  if (parts.some(part => NON_PERSON_NAME_WORDS.has(part))) return false;
  return parts.every(part => /^[a-z][a-z0-9'-]*$/i.test(part));
}

function looksLikeUsableMobile(value = '') {
  const digits = phoneDigits(value);
  return digits.length >= 8 && digits.length <= 15;
}

async function closeResolvedPendingInvitations(base44, { claim, userId }) {
  if (!claim?.listing_slug) return;
  const pendingInvitations = await base44.asServiceRole.entities.DirectoryClaimInvitation.filter({
    listing_slug: claim.listing_slug,
    status: 'pending',
  }, '-created_date', 100);
  const claimEmail = normaliseEmail(claim.claimant_email || '');
  const claimName = normaliseName(claim.claimant_name || '');
  for (const invite of pendingInvitations || []) {
    const sameUser = invite.used_by_user_id && String(invite.used_by_user_id) === String(userId || '');
    const samePhone = invite.contact_phone && claim.claimant_phone && phoneLooksSame(invite.contact_phone, claim.claimant_phone);
    const sameName = invite.contact_name && claimName && normaliseName(invite.contact_name) === claimName;
    const sameEmailAndName = invite.contact_email && claimEmail &&
      normaliseEmail(invite.contact_email) === claimEmail && sameName;
    if (!sameUser && !samePhone && !sameEmailAndName) continue;
    await base44.asServiceRole.entities.DirectoryClaimInvitation.update(invite.id, {
      status: 'revoked',
    });
  }
}

function randomInviteToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function hashInviteToken(token = '') {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(token || '')));
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function createTrustedClaimInvitation(base44, { listing, user, contactName = '', contactEmail = '', contactPhone = '', channel = 'email', accessRole = 'owner' }) {
  const token = randomInviteToken();
  const tokenHash = await hashInviteToken(token);
  const inviteLifetimeHours = accessRole === 'editor' ? 72 : 14 * 24;
  const expiresAt = new Date(Date.now() + (inviteLifetimeHours * 60 * 60 * 1000)).toISOString();
  const createdInvitation = await base44.asServiceRole.entities.DirectoryClaimInvitation.create({
    listing_slug: listing.slug,
    listing_name_snapshot: listing.name,
    contact_name: String(contactName || '').trim().slice(0, 160) || null,
    contact_email: normaliseEmail(contactEmail || '').slice(0, 240) || null,
    contact_phone: String(contactPhone || '').trim().slice(0, 80) || null,
    channel,
    access_role: accessRole === 'editor' ? 'editor' : 'owner',
    token_hash: tokenHash,
    status: 'pending',
    created_by_user_id: user.id,
    expires_at: expiresAt,
  });
  return {
    id: createdInvitation?.id || null,
    token,
    expiresAt,
    claimUrl: `https://rallyhub.ie/directory/${encodeURIComponent(listing.slug)}/claim?invite=${encodeURIComponent(token)}`,
  };
}

function recentCount(rows:any[] = [], hours = 24) {
  const cutoff = Date.now() - (hours * 60 * 60 * 1000);
  return rows.filter(row => {
    const t = Date.parse(String(row?.created_date || ''));
    return Number.isFinite(t) && t >= cutoff;
  }).length;
}

const RALLYHUB_NAVY = '#07184c';
const RALLYHUB_GREEN = '#078e48';

function escapeHtml(value = '') {
  return String(value || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function standardDirectorySignatureText() {
  return 'Yours in sport,\nBrian Moore\nFounder, RallyHub\n087 810 0333\nrallyhubapp@gmail.com';
}

function normaliseDirectorySignatureText(value = '') {
  const raw = String(value || '').trim();
  const body = raw.replace(/\n*Yours in sport,[\s\S]*$/i, '').trim();
  return `${body}\n\n${standardDirectorySignatureText()}`.trim();
}

function friendlyLinkLabel(url = '') {
  const clean = String(url || '').replace(/[.,;!?]+$/, '');
  if (clean.includes('/directory/quick-start')) return 'Quick Start Guide';
  if (clean.includes('/directory/story')) return 'Directory Explainer';
  if (clean.includes('/directory/help')) return 'Club Guide & Help';
  if (clean.includes('/app/admin?tab=directory')) return 'Open Directory Admin';
  if (clean.includes('/about')) return 'About RallyHub';
  if (/^https?:\/\/rallyhub\.ie\/?$/i.test(clean)) return 'RallyHub.ie';
  return clean.replace(/^https?:\/\//i, '');
}

function textToBrandedHtml(value = '', primaryUrl = '') {
  let text = String(value || '').replace(/\r/g, '').trim();
  text = text.replace(/\n*Yours in sport,[\s\S]*$/i, '').trim();
  if (primaryUrl) {
    text = text.replaceAll(primaryUrl, '');
    text = text.replace(/(^|\n)\s*(Your (?:personal secure invitation|secure (?:claim|editor)) link|Manage your listing|To claim and manage this listing, accept your personal invitation here):\s*(?=\n|$)/gi, '$1');
  }
  const escaped = escapeHtml(text);
  const linked = escaped.replace(/https:\/\/[^\s<]+/g, matched => {
    const decoded = matched.replace(/&amp;/g, '&');
    const url = decoded.replace(/[.,;!?]+$/, '');
    return `<a href="${escapeHtml(url)}" style="color:${RALLYHUB_GREEN};font-weight:700;text-decoration:underline;">${escapeHtml(friendlyLinkLabel(url))}</a>`;
  });
  return linked
    .split(/\n{2,}/)
    .map(block => `<p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#334155;">${block.replace(/\n/g, '<br>')}</p>`)
    .join('');
}

function publicClaim(claim) {
  if (!claim) return null;
  return {
    id: claim.id,
    listing_slug: claim.listing_slug,
    listing_name_snapshot: claim.listing_name_snapshot,
    claimant_name: claim.claimant_name,
    claimant_role: claim.claimant_role,
    claimant_phone: claim.claimant_phone || null,
    claimant_message: claim.claimant_message || null,
    public_name_opt_out: claim.public_name_opt_out === true,
    public_phone_opt_out: claim.public_phone_opt_out === true,
    status: claim.status,
    created_date: claim.created_date,
    reviewed_at: claim.reviewed_at,
    review_notes: claim.status === 'rejected' ? claim.review_notes || null : null,
  };
}

function publicListingRequest(request) {
  if (!request) return null;
  return {
    id: request.id,
    club_name: request.club_name,
    listing_type: request.listing_type || 'club',
    listing_category_label: request.listing_category_label || null,
    service_area: request.service_area || null,
    county: request.county || null,
    town: request.town || null,
    status: request.status,
    approved_listing_slug: request.approved_listing_slug || null,
    created_date: request.created_date,
    reviewed_at: request.reviewed_at || null,
    review_notes: request.status === 'rejected' ? request.review_notes || null : null,
  };
}

function slugify(value = '') {
  return normaliseName(value).replace(/\s+/g, '-').replace(/^-+|-+$/g, '') || 'listing';
}

async function directoryCategoryConfig(base44:any, keyRaw:any) {
  const key = String(keyRaw || 'club').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').slice(0, 80) || 'club';
  try {
    const rows = await base44.asServiceRole.entities.DirectoryCategory.filter({ key }, 'sort_order', 5);
    if (rows?.[0]) return {
      key,
      label: rows[0].label || key,
      pluralLabel: rows[0].plural_label || rows[0].label || key,
      locationMode: rows[0].location_mode || 'none',
      commercialListing: rows[0].commercial_listing === true,
    };
  } catch(error) {
    // When the provider quota is exhausted, don't continue issuing pointless reads.
    if(directoryRetryAfter(error))throw error;
  }
  const fallback:any = {
    club: { label:'Club / place to play', pluralLabel:'Clubs & places to play', locationMode:'county', commercialListing:false },
    tournaments_events: { label:'Tournament / event organiser', pluralLabel:'Tournaments & events', locationMode:'service_area', commercialListing:false },
    coaching: { label:'Coach / coaching', pluralLabel:'Coaching', locationMode:'service_area', commercialListing:false },
    holidays: { label:'Pickleball holiday', pluralLabel:'Pickleball holidays', locationMode:'service_area', commercialListing:true },
    equipment: { label:'Equipment / supplier', pluralLabel:'Equipment & suppliers', locationMode:'none', commercialListing:true },
    other: { label:'Other pickleball service', pluralLabel:'Other pickleball services', locationMode:'service_area', commercialListing:true },
  }[key] || { label:key.replace(/_/g,' '), pluralLabel:key.replace(/_/g,' '), locationMode:'none', commercialListing:false };
  return { key, ...fallback };
}

function safePublicUrl(value = '', kind = 'website') {
  let raw = String(value || '').trim();
  if (!raw) return null;
  if (/^@[A-Za-z0-9._-]+$/.test(raw)) {
    const handle = raw.slice(1);
    if (kind === 'facebook') raw = `https://www.facebook.com/${handle}`;
    else if (kind === 'instagram') raw = `https://www.instagram.com/${handle}/`;
    else return null;
  } else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && /^(?:www\.)?[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?:\/.*)?$/.test(raw)) {
    raw = `https://${raw}`;
  }
  try {
    const url = new URL(raw);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null;
  } catch { return null; }
}

async function resolveListing(base44, listingSlug) {
  const staticListing = directoryVerificationIndex.find(x => x.slug === listingSlug);
  if (staticListing) return staticListing;
  const rows = await base44.asServiceRole.entities.DirectoryListingRecord.filter({ slug: listingSlug, status: 'active' }, '-published_at', 5);
  const row = rows?.[0];
  if (!row) return null;
  let contacts = [];
  try { contacts = row.trusted_contacts_json ? JSON.parse(row.trusted_contacts_json) : []; } catch { contacts = []; }
  return {
    slug: row.slug,
    name: row.name,
    listingType: row.listing_type || 'club',
    county: row.county,
    verificationStatus: 'unclaimed',
    contacts: Array.isArray(contacts) ? contacts : [],
  };
}

async function uniqueListingSlug(base44, clubName) {
  const base = slugify(clubName);
  const staticSlugs = new Set(directoryVerificationIndex.map(x => x.slug));
  // Check a few exact slug candidates, including archived listings, rather than
  // loading the full catalogue or missing a collision beyond its first page.
  for(let offset=0;offset<96;offset+=32){
    const candidates=Array.from({length:32},(_,i)=>offset+i===0?base:base+'-'+(offset+i+1)).filter(slug=>!staticSlugs.has(slug));
    if(!candidates.length)continue;
    const rows=await base44.asServiceRole.entities.DirectoryListingRecord.filter({slug:{$in:candidates}},'-published_at',candidates.length);
    const used=new Set((rows||[]).map((row:any)=>row.slug));
    const available=candidates.find(slug=>!used.has(slug));
    if(available)return available;
  }
  throw new Error('No available Directory listing slug in the reserved range');
}

async function hardenDirectoryOnlyAccount(base44:any, userId:string) {
  const users = await base44.asServiceRole.entities.User.filter({ id:userId });
  const target = users?.[0];
  if (!target || target.role === 'admin') return;
  const [clubAccess, tenantAccess] = await Promise.all([
    base44.asServiceRole.entities.ClubUserAccess.filter({ user_id:userId, status:'active' }),
    base44.asServiceRole.entities.TenantUserAccess.filter({ user_id:userId, status:'active' }),
  ]);
  if ((clubAccess || []).length || (tenantAccess || []).length) return;
  await base44.asServiceRole.entities.User.update(userId, {
    account_scope: 'directory',
    approval_status: 'pending',
    active_tenant_id: null,
    active_club_id: null,
    active_tenant_role: null,
    active_club_role: null,
    security_context_updated_at: new Date().toISOString(),
  });
}

async function grantAccess(base44, { listing, userId, claimId, grantedByUserId = null, notes = '', role = 'editor' }) {
  const existing = await base44.asServiceRole.entities.DirectoryListingAccess.filter({
    listing_slug: listing.slug,
    user_id: userId,
  });
  const active = existing.find(x => x.status === 'active');
  if (active) {
    if (role === 'owner' && active.role !== 'owner') {
      await base44.asServiceRole.entities.DirectoryListingAccess.update(active.id, { role: 'owner' });
      await hardenDirectoryOnlyAccount(base44, userId);
      const refreshed = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ id: active.id });
      return refreshed[0] || { ...active, role: 'owner' };
    }
    await hardenDirectoryOnlyAccount(base44, userId);
    return active;
  }

  const revoked = existing.find(x => x.status === 'revoked');
  if (revoked) {
    await base44.asServiceRole.entities.DirectoryListingAccess.update(revoked.id, {
      status: 'active',
      role: role === 'owner' ? 'owner' : 'editor',
      verification_claim_id: claimId,
      granted_by_user_id: grantedByUserId,
      granted_at: new Date().toISOString(),
      revoked_by_user_id: null,
      revoked_at: null,
      notes,
    });
    await hardenDirectoryOnlyAccount(base44, userId);
    const refreshed = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ id: revoked.id });
    return refreshed[0] || revoked;
  }

  const created = await base44.asServiceRole.entities.DirectoryListingAccess.create({
    listing_slug: listing.slug,
    listing_name_snapshot: listing.name,
    user_id: userId,
    role: role === 'owner' ? 'owner' : 'editor',
    status: 'active',
    ...(claimId ? { verification_claim_id: claimId } : {}),
    ...(grantedByUserId ? { granted_by_user_id: grantedByUserId } : {}),
    granted_at: new Date().toISOString(),
    notes,
  });
  await hardenDirectoryOnlyAccount(base44, userId);
  return created;
}

async function sendClaimInviteEmail(base44, { user, listing, contactEmail, contactName, claimUrl, accessRole = 'owner', customText = '', customSubject = '', previewOnly = false, previewCategoryDraft = false }) {
  const to = normaliseEmail(contactEmail);
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return { sent: 0, error: 'A valid club contact email is required.' };
  }
  if (!previewOnly) {
  const auditAction = 'credit_guard_directory_claim_invite';
  const [userRows, globalRows] = await Promise.all([
    base44.asServiceRole.entities.AuditLog.filter({ user_id: user.id, action: auditAction }, '-created_date', 30),
    base44.asServiceRole.entities.AuditLog.filter({ action: auditAction }, '-created_date', 120),
  ]);
  if (recentCount(userRows || [], 24) >= 20 || recentCount(globalRows || [], 24) >= 100) {
    return { sent: 0, limited: true, error: 'Claim-invitation email limit reached for today.' };
  }
  await base44.asServiceRole.entities.AuditLog.create({
    tenant_id: String(user.active_tenant_id || 'platform'),
    ...(user.active_club_id ? { club_id: user.active_club_id } : {}),
    user_id: user.id,
    action: auditAction,
    entity_type: 'DirectoryClaimInvitation',
    entity_id: String(listing.slug).slice(0, 220),
    scope_type: 'CreditAction',
    scope_id: to.slice(0, 120),
    after_state: JSON.stringify({ listingSlug: listing.slug, recipient: to, windowHours: 24 }),
    reason: 'Reserved before sending a RallyHub Directory claim invitation.',
  });
  }
  const delegated = accessRole === 'editor';
  const recipientName = String(contactName || '').trim().split(/\s+/)[0] || 'there';
  // Coach invitations are composed ONLY from the owner-approved Communications Centre
  // body. Never fall back to the old hard-coded club copy if a template is missing.
  const coachInvite = !delegated && ['coach','coaching'].includes(String(listing?.listingType || listing?.listing_type || '').toLowerCase());
  const categoryMap:any = {coach:'coaching',coaching:'coaching',equipment:'suppliers',supplier:'suppliers',suppliers:'suppliers',club:'clubs',holiday:'holidays',holidays:'holidays',events:'events',event:'events',organiser:'events'};
  const directoryCategory = categoryMap[String(listing?.listingType || listing?.listing_type || 'club').toLowerCase()] || 'clubs';
  const categoryInvitationPurpose = `directory_${directoryCategory}_invitation`;
  let categoryInvitationTemplate:any = null;
  if(!delegated && !coachInvite && directoryCategory !== 'clubs') {
    const categoryRows = await base44.asServiceRole.entities.CommunicationTemplate.filter({owner_scope:'platform',purpose:categoryInvitationPurpose,status:previewOnly&&previewCategoryDraft?'draft':'approved'},'-updated_date',5);
    categoryInvitationTemplate=categoryRows?.[0];
    if(!categoryInvitationTemplate)throw new Error(`Directory ${directoryCategory} invitation blocked: review and approve its category-specific template first.`);
    const raw=String(categoryInvitationTemplate.plain_text_template || '');
    for(const token of ['{{CONTACT_NAME}}','{{LISTING_NAME}}','{{CLAIM_LINK}}'])if(!raw.includes(token))throw new Error(`Directory ${directoryCategory} invitation missing ${token}`);
  }

  let coachingTemplate:any = null;
  if(coachInvite){
    const rows=await base44.asServiceRole.entities.CommunicationTemplate.filter({owner_scope:'platform',purpose:'directory_claim_coaching',status:'approved'},'-updated_date',5);
    coachingTemplate=rows?.[0] || null;
    if(!coachingTemplate)throw new Error('Coach invitation blocked: approve the coaching invitation template in Communications Centre first.');
    const raw=String(coachingTemplate.plain_text_template || '').trim();
    if(!raw.includes('{{CLAIM_LINK}}') || !raw.includes('{{CONTACT_NAME}}') || !raw.includes('{{LISTING_NAME}}'))throw new Error('Coach invitation blocked: required personalised placeholders missing from approved template.');
    if(/\b14 coaches\b/i.test(raw))throw new Error('Coach invitation blocked: review the approved template to remove the coach count.');
  }

  const sharedStory = `Conall and I started RallyHub as a father-and-son project, originally to solve some of the practical things we needed for Clare Pickleball. It has grown from there, and the first public phase is the RallyHub Club Directory — helping players find clubs, venues and regular sessions around Ireland.`;
  const ownerBody = `Hi ${recipientName},\n\nI’m getting in touch because I’ve put together a free RallyHub Directory listing for ${listing.name} as part of a wider effort to improve information on pickleball clubs around Ireland, following David Molloy’s request for help updating the national club map.\n\n${sharedStory}\n\nI’ve already created the ${listing.name} listing, so most of the work is done. I’d simply like you to have a look, claim the listing and correct or add anything that needs updating.\n\nOnce verified, you’ll become the Primary Directory Owner for ${listing.name}, which means you can manage the club’s public Directory information directly.\n\nThe Directory listing is completely free. There is no subscription, no catch and no obligation to use any other RallyHub services.\n\nRallyHub is also developing other optional club tools around session management, King of the Court, tournaments and events, but those are separate from your free Directory listing.\n\nYour secure claim link:\n${claimUrl}\n\nThe link is personal to you, can only be used once and expires after 14 days.\n\nIf you’d like to have a quick look at RallyHub first:\nAbout RallyHub: https://rallyhub.ie/about\n1-page Directory Explainer: https://rallyhub.ie/directory/story\n\nClub Guide & Help: https://rallyhub.ie/directory/help\nQuick Start Guide: https://rallyhub.ie/directory/quick-start\n\nThere is also a Feedback area inside RallyHub, and I’m always happy to hear suggestions about what would genuinely be useful to clubs.\n\nIf you have any difficulty claiming the listing, just WhatsApp or call me.\n\nYours in sport,\nBrian Moore\n087 810 0333\nrallyhubapp@gmail.com\nhttps://rallyhub.ie`;
  const editorBody = `Hi ${recipientName},\n\nYou’ve been invited as a Directory Editor for ${listing.name} on RallyHub. This gives you access to help maintain the club’s public Directory information only. It does not give access to RallyHub Club, tournaments, players or club administration.\n\nYour secure editor link:\n${claimUrl}\n\nThe link is personal to you, can only be used once and expires after 72 hours.\n\nAbout RallyHub: https://rallyhub.ie/about\nClub Guide & Help: https://rallyhub.ie/directory/help\n\nYours in sport,\nBrian Moore\n087 810 0333\nrallyhubapp@gmail.com\nhttps://rallyhub.ie`;
  const subject = (coachInvite ? String(customSubject || coachingTemplate.subject_template || '').trim().slice(0,180) : categoryInvitationTemplate ? String(categoryInvitationTemplate.subject_template || '').replace(/{{\s*LISTING_NAME\s*}}/g,String(listing.name)).slice(0,180) : String(customSubject || '').trim().slice(0, 180)) || (delegated
    ? `An invitation to help manage ${listing.name} on the RallyHub Directory`
    : `Your free RallyHub Directory listing – ${listing.name}`);
  const coachingText=coachInvite ? String(customText || coachingTemplate.plain_text_template).replace(/\\n/g,'\n').replace(/{{\s*CONTACT_NAME\s*}}/g,recipientName).replace(/{{\s*LISTING_NAME\s*}}/g,String(listing.name)).replace(/{{\s*CLAIM_LINK\s*}}/g,claimUrl) : '';
  const categoryText=categoryInvitationTemplate ? String(categoryInvitationTemplate.plain_text_template).replace(/{{\s*CONTACT_NAME\s*}}/g,recipientName).replace(/{{\s*LISTING_NAME\s*}}/g,String(listing.name)).replace(/{{\s*CLAIM_LINK\s*}}/g,claimUrl) : '';
  const textBody = normaliseDirectorySignatureText(coachInvite ? coachingText : categoryInvitationTemplate ? categoryText : String(customText || '').trim() || (delegated ? editorBody : ownerBody));
  const actionLabel = delegated ? 'Open your editor invitation' : 'Claim your free Directory listing';
  const inviteTitle = delegated
    ? `Directory Editor invitation · ${listing.name}`
    : `Your free Directory listing · ${listing.name}`;
  const htmlBody = await rallyHubEmailShellUsingTemplate(base44,coachInvite?'directory_claim_coaching':categoryInvitationTemplate?categoryInvitationPurpose:delegated?'directory_claim_editor':'directory_claim',{
    title: coachInvite ? `Your coaching profile · ${listing.name}` : inviteTitle,
    preheader: coachInvite ? `Your coaching profile is ready to claim and review.` : delegated
      ? `You have been invited to help manage ${listing.name} on the RallyHub Directory.`
      : `Your free RallyHub Directory listing for ${listing.name} is ready to claim.`,
    // Every coach invitation, including its HTML body, must use the approved
    // Communications Centre wording. Keep the CTA in the branded shell.
    content: coachInvite ? textToBrandedHtml(textBody, claimUrl) : `${textToBrandedHtml(textBody, claimUrl)}
      <div style="margin:4px 0 0;padding:15px 17px;border:1px solid #cfe6d7;background:#f1faf4;border-radius:12px;">
        <div style="font-size:13px;font-weight:800;color:${RALLYHUB_NAVY};margin-bottom:5px;">Directory access only</div>
        <div style="font-size:13px;line-height:1.6;color:#52606d;">The RallyHub Directory listing is free. This secure invitation is personal, single-use and expires after ${delegated ? '72 hours' : '14 days'}. Directory access does not grant access to a club’s members, tournaments, matches or administration.</div>
      </div>`,
    actionUrl: claimUrl,
    actionLabel: coachInvite ? 'Claim your coaching profile' : directoryCategory==='suppliers' ? 'Claim your supplier profile' : actionLabel,
    afterActionContent: coachInvite ? `<div style="margin:12px 0 16px;padding:16px 18px;border:1px solid #e0e8ed;border-radius:12px;background-color:#f7fafc;color:#334155;font:13px/1.6 Arial,sans-serif;"><strong style="color:#07184c;">More information and support</strong><p style="margin:8px 0 4px;">Need help? <a href="https://rallyhub.ie/directory/help#coaching" style="color:#075f9c;font-weight:bold;">Coaching Help Centre</a></p><p style="margin:4px 0;">Browse <a href="https://rallyhub.ie/directory/category/coaching" style="color:#075f9c;font-weight:bold;">the Coaching Directory</a>.</p><p style="margin:8px 0 0;">Your coaching email and mobile number are not published on the profile. Players can reach you through the protected Contact Coach form.</p></div>` : '',
    utilityLinks: coachInvite ? [] : undefined,
    allowTemplateBody:!coachInvite && !categoryInvitationTemplate && !String(customText||'').trim(),
    templateVariables:{CONTACT_NAME:recipientName,LISTING_NAME:listing.name,CLAIM_LINK:claimUrl},
    requiredTemplateTokens:['CLAIM_LINK'],
    journeyCategory: coachInvite ? '' : String(listing?.listingType || listing?.listing_type || 'club'),
    footerNote: 'RallyHub Directory',
  });

  if (previewOnly) return {preview:true,to,subject,textBody,htmlBody};
  await sendWithConfiguredEmailTransport(
    base44,
    { scopeType: 'platform', purpose: 'directory' },
    { to, subject, textBody, htmlBody },
  );
  return { sent: 1, to, claimUrl };
}

async function sendDirectoryWelcomeEmail(base44, { listing, recipientName = '', recipientEmail = '' }) {
  const to = normaliseEmail(recipientEmail);
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return { sent: 0, error: 'A valid Directory owner/editor email is required.' };
  }
  const firstName = String(recipientName || '').trim().split(/\s+/)[0] || 'there';
  const clubName = String(listing?.name || listing?.slug || 'your listing').trim();
  const listingSlug = String(listing?.slug || '').trim();
  const listingType = String(listing?.listingType || listing?.listing_type || 'club');
  const isClubListing = listingType === 'club';
  const manageUrl = `https://rallyhub.ie/directory/${encodeURIComponent(listingSlug)}/edit?guided=1`;
  const helpUrl = 'https://rallyhub.ie/directory/help';
  const categoryMap:any = {coach:'coaching',coaching:'coaching',equipment:'suppliers',supplier:'suppliers',suppliers:'suppliers',club:'clubs',holiday:'holidays',holidays:'holidays',events:'events',event:'events',organiser:'events'};
  const directoryCategory = categoryMap[listingType.toLowerCase()] || 'clubs';
  if(directoryCategory !== 'clubs'){
    const purpose=`directory_${directoryCategory}_access_approved`;
    const templates=await base44.asServiceRole.entities.CommunicationTemplate.filter({owner_scope:'platform',purpose,status:'approved'},'-updated_date',5);
    const template=templates?.[0];
    if(!template)return {sent:0,pendingTemplate:true,error:`${directoryCategory} access-approved email awaiting Communications Centre approval`};
    const values:any={CONTACT_NAME:firstName,LISTING_NAME:clubName,MANAGE_LINK:manageUrl};
    const fill=(value:string)=>String(value||'').replace(/{{\s*(CONTACT_NAME|LISTING_NAME|MANAGE_LINK)\s*}}/g,(_,key)=>values[key]);
    const categorySubject=fill(template.subject_template);
    const categoryText=fill(template.plain_text_template);
    if(!categorySubject||!categoryText||/{{\s*[A-Z_]+\s*}}/.test(categorySubject+categoryText))return {sent:0,error:'Approved category email has unresolved placeholders'};
    const safeContent=categoryText.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>');
    const categoryHtml=await rallyHubEmailShellUsingTemplate(base44,purpose,{title:`Welcome to the RallyHub ${directoryCategory} Directory`,preheader:`Your access to ${clubName} has been approved.`,content:`<p>${safeContent}</p>`,actionUrl:manageUrl,actionLabel:'Continue your guided profile',footerNote:'RallyHub Directory'});
    await sendWithConfiguredEmailTransport(base44,{scopeType:'platform',purpose:'directory'},{to,subject:categorySubject,textBody:categoryText,htmlBody:categoryHtml});
    await base44.asServiceRole.entities.AuditLog.create({tenant_id:'platform',user_id:'system',action:'directory_welcome_email_sent',entity_type:'DirectoryListing',entity_id:listingSlug.slice(0,220),scope_type:'DirectoryListing',scope_id:listingSlug.slice(0,220),after_state:JSON.stringify({recipient:to,listingSlug,purpose}),reason:'Category-specific RallyHub Directory access-approved email sent.'}).catch(()=>{});
    return {sent:1,to,subject:categorySubject};
  }
  const subject = `Welcome to RallyHub – your ${clubName} Directory listing is ready`;
  const textBody = isClubListing ? `Hi ${firstName},

Thanks for connecting with RallyHub. Your access to the ${clubName} Directory listing is now ready.

Your listing is now ready for you to manage. You can check or update the club description, public contact details, venues and regular sessions at any time.

Manage your listing:
${manageUrl}

Using Spond? You can connect your club’s Spond account under Enhanced listing. RallyHub can scan your upcoming Spond events and bring in your regular venues and session times.

Club Guide & Help:
${helpUrl}

If there is anything we can do to help, just reply to this email.

Thanks again for being part of it.

Yours in sport,

Brian Moore
RallyHub
https://rallyhub.ie` : `Hi ${firstName},

Thanks for connecting with RallyHub. Your access to the ${clubName} Directory listing is now ready.

You can update the listing name, description, public contact details, area or service coverage, website and social links at any time.

Manage your listing:
${manageUrl}

Directory Help:
${helpUrl}

If there is anything we can do to help, just reply to this email.

Thanks again for being part of the RallyHub Pickleball Directory.

Yours in sport,

Brian Moore
RallyHub
https://rallyhub.ie`;
  const finalTextBody = normaliseDirectorySignatureText(textBody);
  const htmlBody = await rallyHubEmailShellUsingTemplate(base44,'directory_welcome',{
    title: `Welcome to the RallyHub Directory`,
    preheader: `Your ${clubName} Directory listing is ready to manage.`,
    content: `${textToBrandedHtml(finalTextBody, manageUrl)}
      <div style="margin:4px 0 0;padding:15px 17px;border:1px solid #cfe6d7;background:#f1faf4;border-radius:12px;">
        <div style="font-size:13px;font-weight:800;color:${RALLYHUB_NAVY};margin-bottom:5px;">Your listing is ready</div>
        <div style="font-size:13px;line-height:1.6;color:#52606d;">${isClubListing ? 'You can update your club description, public contact details, venues and regular sessions at any time. If you use Spond, Enhanced listing can help bring in regular venue and session information.' : 'You can update the listing description, public contact details, service area, website and social links at any time.'}</div>
      </div>`,
    actionUrl: manageUrl,
    actionLabel: 'Continue your guided setup',
    secondaryActionUrl: helpUrl,
    secondaryActionLabel: 'Club Guide & Help',
    allowTemplateBody:true,
    templateVariables:{'recipient.first_name':firstName,'listing.name':clubName,'links.manage_listing':manageUrl},
    requiredTemplateTokens:['links.manage_listing'],
    footerNote: 'RallyHub Directory',
  });
  await sendWithConfiguredEmailTransport(
    base44,
    { scopeType: 'platform', purpose: 'directory' },
    { to, subject, textBody: finalTextBody, htmlBody },
  );
  try {
    await base44.asServiceRole.entities.AuditLog.create({
      tenant_id: 'platform',
      user_id: 'system',
      action: 'directory_welcome_email_sent',
      entity_type: 'DirectoryListing',
      entity_id: listingSlug.slice(0, 220),
      scope_type: 'DirectoryListing',
      scope_id: listingSlug.slice(0, 220),
      after_state: JSON.stringify({ recipient: to, listingSlug }),
      reason: 'RallyHub Directory welcome email sent after access was granted or manually resent by an administrator.',
    });
  } catch {}
  return { sent: 1, to, subject };
}

async function trySendDirectoryWelcomeEmail(base44, args) {
  try {
    return await sendDirectoryWelcomeEmail(base44, args);
  } catch (error) {
    console.warn('Directory welcome email failed without blocking access approval', error?.message || error);
    return { sent: 0, error: error?.message || 'Welcome email could not be sent.' };
  }
}

async function trySendDirectoryWelcomeEmailOnce(base44, args) {
  // Coach owner journey has two emails only: invitation and profile-completed thank-you.
  // Claim approval is a workflow step, not another customer email.
  if (['coach','coaching'].includes(String(args?.listing?.listingType || args?.listing?.listing_type || '').toLowerCase())) return {sent:0,skipped:true,reason:'coach_two_email_journey'};
  const listingSlug = String(args?.listing?.slug || '').trim();
  const recipientEmail = normaliseEmail(args?.recipientEmail || '');
  if (listingSlug) {
    try {
      const logs = await base44.asServiceRole.entities.AuditLog.filter({
        action: 'directory_welcome_email_sent',
        scope_id: listingSlug,
      }, '-created_date', 20);
      const alreadySent = (logs || []).some(row => {
        try {
          const payload = row?.after_state ? JSON.parse(row.after_state) : null;
          return !recipientEmail || normaliseEmail(payload?.recipient || '') === recipientEmail;
        } catch {
          return false;
        }
      });
      if (alreadySent) return { sent: 0, skipped: true, alreadySent: true };
    } catch {}
  }
  return trySendDirectoryWelcomeEmail(base44, args);
}

async function sendAdminDirectoryEmail(base44, { user, subject, body, kind, contextId }) {
  try {
    const auditAction = 'credit_guard_directory_email';
    const [userRows, globalRows] = await Promise.all([
      base44.asServiceRole.entities.AuditLog.filter({ user_id: user.id, action: auditAction }, '-created_date', 20),
      base44.asServiceRole.entities.AuditLog.filter({ action: auditAction }, '-created_date', 70),
    ]);
    if (recentCount(userRows || [], 24) >= 10 || recentCount(globalRows || [], 24) >= 50) {
      console.warn('Directory notification email suppressed by usage protection', { kind, userId: user.id });
      return { sent: 0, limited: true };
    }

    // Reserve the allowance before the credit-consuming email call. If the audit
    // cannot be written, fail closed: the directory request remains in Admin review.
    await base44.asServiceRole.entities.AuditLog.create({
      tenant_id: String(user.active_tenant_id || 'platform'),
      ...(user.active_club_id ? { club_id: user.active_club_id } : {}),
      user_id: user.id,
      action: auditAction,
      entity_type: 'DirectoryNotification',
      entity_id: String(contextId || user.id).slice(0, 220),
      scope_type: 'CreditAction',
      scope_id: String(kind || 'directory_review').slice(0, 120),
      after_state: JSON.stringify({ perUserLimit: 10, globalLimit: 50, windowHours: 24 }),
      reason: 'Reserved before a directory review email to protect Base44 usage credits.',
    });

    // The review destination is stored in an admin-only settings entity so the real
    // mailbox is never exposed in public UI or bundled frontend code.
    const settings = await base44.asServiceRole.entities.DirectorySettings.filter({
      key: 'directory-review',
      active: true,
    });
    const to = String(settings?.[0]?.review_email || '').trim().toLowerCase();
    if (!to) return { sent: 0 };

    const adminUrl = String(body || '').match(/https:\/\/rallyhub\.ie\/app\/admin[^\s]*/i)?.[0] || '';
    const finalTextBody = normaliseDirectorySignatureText(body);
    const htmlBody = await rallyHubEmailShellUsingTemplate(base44,kind==='claim_review'?'directory_verification_admin':kind==='new_club_review'?'directory_new_submission_admin':'directory_review_admin',{
      title: subject.replace(/^\[RallyHub Directory\]\s*/i, ''),
      preheader: 'RallyHub Directory admin notification',
      content: textToBrandedHtml(finalTextBody, adminUrl),
      actionUrl: adminUrl,
      actionLabel: adminUrl ? 'Open Directory Admin' : '',
      footerNote: 'RallyHub Directory',
    });
    await sendWithConfiguredEmailTransport(
      base44,
      { scopeType: 'platform', purpose: 'directory' },
      { to, subject, textBody: finalTextBody, htmlBody },
    );
    return { sent: 1 };
  } catch (error) {
    // A notification failure must never lose the underlying claim/request; it remains
    // visible in the RallyHub Admin panel for review.
    console.warn('Directory admin email notification failed', error?.message || error);
    return { sent: 0, error: error?.message || String(error) };
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Sign in required' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const action = body.action || 'submit';

    if (action === 'pending_account_claims') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const accountId = typeof body.accountId === 'string' ? body.accountId : '';
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(accountId)) return Response.json({ error: 'Choose a RallyHub account.' }, { status: 400 });
      const rows = await base44.asServiceRole.entities.DirectoryClaim.filter({ claimant_user_id: accountId, status: 'pending' }, '-created_date', 25);
      return Response.json({ success: true, claims: rows.map(claim => ({
        id: claim.id, listingName: claim.listing_name_snapshot || claim.listing_slug,
        claimantName: claim.claimant_name, claimantEmail: claim.claimant_email, claimantRole: claim.claimant_role,
        identityComplete: looksLikePersonalFullName(claim.claimant_name) && looksLikeUsableMobile(claim.claimant_phone),
        identityConfirmed: Boolean(claim.identity_admin_confirmed_at),
        emailMatch: Boolean(claim.email_match), nameMatch: Boolean(claim.name_match), phoneMatch: Boolean(claim.phone_match),
      })) });
    }

    if (action === 'pending_admin_count' || action === 'pending_admin_queue') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const {DirectoryClaim,DirectoryListingRequest,DirectoryClaimInvitation}=base44.asServiceRole.entities;
      const pending=await pendingDirectoryApprovals({DirectoryClaim,DirectoryListingRequest,DirectoryClaimInvitation}, action === 'pending_admin_queue');
      const pendingClaims=pending.claims.length,pendingListingRequests=pending.listingRequests.length;
      const counts={pendingCount:pendingClaims+pendingListingRequests,pendingClaims,pendingListingRequests};
      return Response.json(action === 'pending_admin_queue' ? {success:true,...pending,...counts} : counts);
    }

    if (action === 'test_clare_mail_gateway') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const to = normaliseEmail(String(body.to || user.email || ''));
      if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
        return Response.json({ error: 'A valid test email address is required.' }, { status: 400 });
      }
      const sent = await sendWithConfiguredEmailTransport(
        base44,
        {
          scopeType: 'tenant',
          purpose: 'club_comms',
          tenantId: '6a9b7790bc4a8d299938bda9',
          clubId: '6a9b779684daba85b3ffdeb5',
        },
        {
          to,
          subject: 'Clare Pickleball — RallyHub mail gateway test',
          textBody: 'This is a test from RallyHub confirming that Clare Pickleball tenant email is being sent through the Clare Pickleball mail gateway.',
          htmlBody: '<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;border:1px solid #d9e2ec;border-radius:16px;overflow:hidden"><div style="background:#0b2a4a;color:white;padding:24px 28px"><div style="font-size:26px;font-weight:800">Clare Pickleball</div><div style="color:#f3c623;font-weight:700;margin-top:4px">RallyHub tenant mail test</div></div><div style="padding:28px"><p style="font-size:16px;line-height:1.6">This test confirms that Clare Pickleball email is now routed separately from RallyHub platform and Directory email.</p><p style="font-size:15px;line-height:1.6">If you are reading this, the Clare Pickleball tenant mail gateway is working correctly.</p><div style="margin-top:24px;padding:14px 16px;background:#fff8d8;border-left:5px solid #f3c623;border-radius:8px"><strong>Sender:</strong> clarepb2025@gmail.com</div><p style="margin-top:26px">Regards,<br><strong>Clare Pickleball</strong><br><span style="color:#667085">Powered by RallyHub</span></p></div></div>',
        }
      );
      return Response.json({ success: true, to, provider: sent?.provider || null, senderEmail: sent?.senderEmail || null });
    }

    if (action === 'save_directory_identity') {
      const fullName = String(body.fullName || '').trim().slice(0, 160);
      const mobile = String(body.mobile || '').trim().slice(0, 80);
      if (!fullName) return Response.json({ error: 'Your name is required' }, { status: 400 });
      if (!mobile) return Response.json({ error: 'Your mobile number is required' }, { status: 400 });
      const existingClubAccess = await base44.asServiceRole.entities.ClubUserAccess.filter({ user_id:user.id, status:'active' });
      await base44.asServiceRole.entities.User.update(user.id, {
        full_name: fullName,
        directory_mobile: mobile,
        ...(authorisedDirectorySuperAdmin(user) || existingClubAccess?.length ? {} : { account_scope: 'directory', approval_status: 'pending' }),
      });
      return Response.json({ success: true, fullName, mobile });
    }

    if (action === 'update_pending_claim') {
      const listingSlug = String(body.listingSlug || '').trim();
      const listing = await resolveListing(base44, listingSlug);
      if (!listing) return Response.json({ error: 'Directory listing not found' }, { status: 404 });
      const claims = await base44.asServiceRole.entities.DirectoryClaim.filter({
        listing_slug: listingSlug,
        claimant_user_id: user.id,
        status: 'pending',
      }, '-created_date', 20);
      const claim = claims?.[0] || null;
      if (!claim) return Response.json({ error: 'No pending Directory verification request was found for this account.' }, { status: 404 });

      const claimantName = String(body.claimantName || '').trim().slice(0, 160);
      const claimantRole = String(body.claimantRole || '').trim().slice(0, 160);
      const claimantPhone = String(body.claimantPhone || '').trim().slice(0, 80);
      const claimantMessage = String(body.claimantMessage || '').trim().slice(0, 1500);
      const publicNameOptOut = body.publicNameOptOut === true;
      const publicPhoneOptOut = body.publicPhoneOptOut === true;
      const networkUpdatesOptIn = body.networkUpdatesOptIn === true;

      if (!looksLikePersonalFullName(claimantName)) {
        return Response.json({ error: 'Please enter your own full name (first name and surname), not a club name or role such as Chairperson.' }, { status: 400 });
      }
      if (!claimantRole) return Response.json({ error: 'Your role or connection to the club is required' }, { status: 400 });
      if (!looksLikeUsableMobile(claimantPhone)) {
        return Response.json({ error: 'Please enter a valid mobile number that RallyHub can use privately to verify your identity.' }, { status: 400 });
      }

      const userEmail = normaliseEmail(user.email);
      const trustedContacts = listing.contacts || [];
      const emailMatch = trustedContacts.some(c => normaliseEmail(c.email) && normaliseEmail(c.email) === userEmail);
      const nameMatch = trustedContacts.some(c => normaliseName(c.name) && normaliseName(c.name) === normaliseName(claimantName));
      const phoneMatch = trustedContacts.some(c => c.phone && phoneLooksSame(c.phone, claimantPhone));
      const now = new Date().toISOString();

      await base44.asServiceRole.entities.User.update(user.id, {
        full_name: claimantName,
        directory_mobile: claimantPhone,
      });
      await base44.asServiceRole.entities.DirectoryClaim.update(claim.id, {
        claimant_name: claimantName,
        claimant_role: claimantRole,
        claimant_phone: claimantPhone,
        claimant_message: claimantMessage || null,
        public_name_opt_out: publicNameOptOut,
        public_phone_opt_out: publicPhoneOptOut,
        email_match: emailMatch,
        name_match: nameMatch,
        phone_match: phoneMatch,
        network_updates_opt_in: networkUpdatesOptIn,
        network_updates_opted_in_at: networkUpdatesOptIn ? (claim.network_updates_opted_in_at || now) : null,
        match_method: 'manual_review',
      });

      await sendAdminDirectoryEmail(base44, {
        user,
        subject: `Directory verification details updated – ${listing.name}`,
        body: `A pending RallyHub Directory verification request has been updated.\n\nClub: ${listing.name}\nName: ${claimantName}\nRole: ${claimantRole}\nEmail: ${user.email}\nMobile: ${claimantPhone}\nPublic name: ${publicNameOptOut ? 'Keep private' : 'No opt-out'}\nPublic mobile: ${publicPhoneOptOut ? 'Keep private' : 'No opt-out'}\n\nReview this request in RallyHub Admin → Directory.\nhttps://rallyhub.ie/app/admin?tab=directory`,
        kind: 'claim_updated',
        contextId: claim.id,
      });

      const refreshed = await base44.asServiceRole.entities.DirectoryClaim.filter({ id: claim.id });
      return Response.json({ success: true, status: 'pending', claim: publicClaim(refreshed?.[0] || claim), hasAccess: false });
    }

    if (action === 'submit') {
      const listingSlug = String(body.listingSlug || '').trim();
      const listing = await resolveListing(base44, listingSlug);
      if (!listing) return Response.json({ error: 'Directory listing not found' }, { status: 404 });
      if (!user.email) return Response.json({ error: 'A verified account email is required' }, { status: 400 });
      const inviteToken = String(body.inviteToken || '').trim().slice(0, 200);

      const existingAccess = (await base44.asServiceRole.entities.DirectoryListingAccess.filter({
        listing_slug: listingSlug,
        user_id: user.id,
      })).find(x => x.status === 'active');
      if (existingAccess) {
        return Response.json({ success: true, verified: true, status: 'approved', hasAccess: true });
      }

      const existingClaims = await base44.asServiceRole.entities.DirectoryClaim.filter({
        listing_slug: listingSlug,
        claimant_user_id: user.id,
      });
      const pending = existingClaims.find(x => x.status === 'pending');
      if (pending && !inviteToken) {
        return Response.json({ success: true, verified: false, status: 'pending', claim: publicClaim(pending), hasAccess: false });
      }

      // Prevent a signed-in account from using the verification workflow as a
      // high-volume email/database spam surface. Platform admins are exempt for testing/support.
      if (!authorisedDirectorySuperAdmin(user)) {
        const recentClaims = await base44.asServiceRole.entities.DirectoryClaim.filter({ claimant_user_id: user.id }, '-created_date', 100);
        if (recentCount(recentClaims, 24) >= 10) {
          return Response.json({ error: 'Too many directory verification requests. Please try again later.' }, { status: 429 });
        }
      }

      const claimantName = String(body.claimantName || user.full_name || user.display_name || '').trim().slice(0, 160);
      const claimantRole = String(body.claimantRole || '').trim().slice(0, 160);
      const claimantPhone = String(body.claimantPhone || '').trim().slice(0, 80);
      const claimantMessage = String(body.claimantMessage || '').trim().slice(0, 1500);
      const publicNameOptOut = body.publicNameOptOut === true;
      const publicPhoneOptOut = body.publicPhoneOptOut === true;
      const networkUpdatesOptIn = body.networkUpdatesOptIn === true;
      if (!claimantName) return Response.json({ error: 'Your full name is required' }, { status: 400 });
      if (!looksLikePersonalFullName(claimantName)) {
        return Response.json({ error: 'Please enter your own full name (first name and surname), not a club name or role such as Chairperson.' }, { status: 400 });
      }
      if (!claimantRole) return Response.json({ error: 'Your role or connection to the club is required' }, { status: 400 });
      if (!claimantPhone) return Response.json({ error: 'Your mobile number is required' }, { status: 400 });
      if (!looksLikeUsableMobile(claimantPhone)) {
        return Response.json({ error: 'Please enter a valid mobile number that RallyHub can use privately to verify your identity.' }, { status: 400 });
      }

      // Keep the Directory identity on the account for future claims. This does not
      // create any RallyHub Club, tenant, player or tournament access.
      const existingClubAccessForClaimant = await base44.asServiceRole.entities.ClubUserAccess.filter({ user_id:user.id, status:'active' });
      await base44.asServiceRole.entities.User.update(user.id, {
        full_name: claimantName,
        directory_mobile: claimantPhone,
        ...(authorisedDirectorySuperAdmin(user) || existingClubAccessForClaimant?.length ? {} : { account_scope: 'directory', approval_status: 'pending' }),
      });

      const userEmail = normaliseEmail(user.email);
      let trustedInvitation:any = null;
      if (inviteToken) {
        const tokenHash = await hashInviteToken(inviteToken);
        const invitations = await base44.asServiceRole.entities.DirectoryClaimInvitation.filter({
          listing_slug: listingSlug,
          token_hash: tokenHash,
          status: 'pending',
        });
        const invitation = invitations?.[0] || null;
        if (!invitation) return Response.json({ error: 'This claim invitation is invalid or has already been used.' }, { status: 403 });
        if (!invitation.expires_at || Date.parse(invitation.expires_at) < Date.now()) {
          await base44.asServiceRole.entities.DirectoryClaimInvitation.update(invitation.id, { status: 'expired' });
          return Response.json({ error: 'This claim invitation has expired. Ask the club administrator for a new invitation.' }, { status: 403 });
        }
        const inviteEmailMatch = invitation.contact_email && normaliseEmail(invitation.contact_email) === userEmail;
        const invitePhoneMatch = invitation.contact_phone && phoneLooksSame(invitation.contact_phone, claimantPhone);
        const invitationIdentityMatch = invitation.channel === 'email'
          ? !!inviteEmailMatch
          : invitation.channel === 'whatsapp'
            ? !!invitePhoneMatch
            : !!(inviteEmailMatch || invitePhoneMatch);
        if (!invitationIdentityMatch) {
          return Response.json({ error: invitation.channel === 'email' ? 'This secure invitation was issued to a different email address.' : 'This secure invitation was issued to a different mobile number.' }, { status: 403 });
        }
        trustedInvitation = invitation;
      }

      const trustedContacts = listing.contacts || [];
      const emailMatch = trustedContacts.some(c => normaliseEmail(c.email) && normaliseEmail(c.email) === userEmail);
      const nameMatch = trustedContacts.some(c => normaliseName(c.name) && normaliseName(c.name) === normaliseName(claimantName));
      const phoneMatch = claimantPhone
        ? trustedContacts.some(c => c.phone && phoneLooksSame(c.phone, claimantPhone))
        : false;

      // Directory claims require RallyHub review before access is granted.
      // A secure invitation verifies that the claimant received the intended email/phone link,
      // but it does not itself approve Directory ownership. This preserves the agreed beta
      // journey: invitation -> sign in/verify -> submit claim -> RallyHub review -> access.
      // The only exception is a platform admin whose trusted name and phone both match.
      const adminIdentityMatch = authorisedDirectorySuperAdmin(user) && nameMatch && phoneMatch;
      const anyExistingAccess = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug: listingSlug, status: 'active' });
      const listingAlreadyVerified = listing.verificationStatus === 'verified' || !!anyExistingAccess?.length;
      const autoVerified = adminIdentityMatch && !listingAlreadyVerified;
      const now = new Date().toISOString();
      const claim = await base44.asServiceRole.entities.DirectoryClaim.create({
        listing_slug: listing.slug,
        listing_name_snapshot: listing.name,
        claimant_user_id: user.id,
        claimant_name: claimantName,
        claimant_role: claimantRole,
        claimant_email: user.email,
        claimant_phone: claimantPhone || null,
        claimant_message: claimantMessage || null,
        public_name_opt_out: publicNameOptOut,
        public_phone_opt_out: publicPhoneOptOut,
        status: autoVerified ? 'auto_verified' : 'pending',
        match_method: autoVerified ? 'platform_admin_identity' : 'manual_review',
        email_match: emailMatch,
        phone_match: phoneMatch,
        name_match: nameMatch,
        network_updates_opt_in: networkUpdatesOptIn,
        network_updates_opted_in_at: networkUpdatesOptIn ? now : null,
        auto_verified_at: autoVerified ? now : null,
      });

      if (autoVerified) {
        const grantedRole = listingAlreadyVerified ? 'editor' : 'owner';
        await grantAccess(base44, {
          listing,
          userId: user.id,
          claimId: claim.id,
          grantedByUserId: null,
          role: grantedRole,
          notes: 'Automatically verified for a known RallyHub platform admin whose trusted name and phone both matched.',
        });
        await base44.asServiceRole.entities.DirectoryListingAudit.create({
          listing_slug: listingSlug,
          user_id: user.id,
          action: grantedRole === 'owner' ? 'owner_assigned' : 'access_granted',
          occurred_at: now,
          after_json: JSON.stringify({ role: grantedRole, source: 'platform_admin_identity' }),
        });
        return Response.json({
          success: true,
          verified: true,
          status: 'auto_verified',
          hasAccess: true,
          message: 'Your connection to this club has been verified.',
        });
      }

      if (trustedInvitation) {
        await base44.asServiceRole.entities.DirectoryClaimInvitation.update(trustedInvitation.id, {
          status: 'used',
          used_by_user_id: user.id,
          used_at: now,
        });
        await base44.asServiceRole.entities.DirectoryListingAudit.create({
          listing_slug: listingSlug,
          user_id: user.id,
          action: 'claim_invitation_accepted',
          occurred_at: now,
          after_json: JSON.stringify({
            invitationId: trustedInvitation.id,
            channel: trustedInvitation.channel,
            requestedRole: trustedInvitation.access_role || 'owner',
            claimId: claim.id,
            outcome: 'pending_admin_review',
          }),
        });
      }

      await sendAdminDirectoryEmail(base44, {
        user,
        kind: 'claim_review',
        contextId: claim.id,
        subject: `[RallyHub Directory] Verification needed — ${listing.name}`,
        body: `A club representative needs manual verification.\n\nClub: ${listing.name}\nCounty: ${listing.county || '(not supplied)'}\nName: ${claimantName}\nRole: ${claimantRole}\nEmail: ${user.email}\nMobile: ${claimantPhone}\n\nVerification signals:\n• Trusted email match: ${emailMatch ? 'Yes' : 'No'}\n• Trusted name match: ${nameMatch ? 'Yes' : 'No'}\n• Trusted phone match: ${phoneMatch ? 'Yes' : 'No'}\n\nMessage: ${claimantMessage || '(none)'}\n\nReview this request in RallyHub Admin → Directory Claims.\nhttps://rallyhub.ie/app/admin?tab=directory`,
      });

      return Response.json({
        success: true,
        verified: false,
        status: 'pending',
        hasAccess: false,
        message: trustedInvitation
          ? 'Your secure invitation has been verified. Your Directory access request is now with RallyHub for review.'
          : 'Your Directory access request has been sent to RallyHub for review.',
      });
    }

    if (action === 'admin_create_unclaimed') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });

      const clubName = String(body.clubName || '').trim().slice(0, 180);
      const category = await directoryCategoryConfig(base44, body.listingType || 'club');
      const listingType = category.key;
      const listingCategoryLabel = String(body.listingCategoryLabel || category.pluralLabel || category.label || '').trim().slice(0, 140);
      const serviceArea = String(body.serviceArea || '').trim().slice(0, 180);
      const county = String(body.county || '').trim().slice(0, 100);
      const town = String(body.town || '').trim().slice(0, 120);
      const primaryVenue = String(body.primaryVenue || '').trim().slice(0, 220);
      const address = String(body.address || '').trim().slice(0, 320);
      const venuePostcode = String(body.venuePostcode || '').trim().slice(0, 40);
      const website = String(body.website || '').trim().slice(0, 320);
      const facebook = String(body.facebook || '').trim().slice(0, 320);
      const instagram = String(body.instagram || '').trim().slice(0, 320);
      const contactName = String(body.contactName || '').trim().slice(0, 160);
      const contactRole = String(body.contactRole || '').trim().slice(0, 160);
      const contactEmail = normaliseEmail(body.contactEmail || '').slice(0, 240);
      const contactPhone = String(body.contactPhone || '').trim().slice(0, 80);
      const publishContact = body.publishContact !== false;
      const notes = String(body.notes || '').trim().slice(0, 1500);

      if (!clubName) return Response.json({ error: 'Listing name is required' }, { status: 400 });
      if (category.locationMode === 'county' && !county) return Response.json({ error: 'County is required for clubs and places to play' }, { status: 400 });
      if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return Response.json({ error: 'The listing contact email is not valid' }, { status: 400 });
      if (!contactEmail && !contactPhone) return Response.json({ error: 'Enter either a listing contact email address or mobile number' }, { status: 400 });

      const staticDuplicate = listingType === 'club' ? directoryVerificationIndex.find(x =>
        normaliseName(x.name) === normaliseName(clubName) &&
        normaliseName(x.county || '') === normaliseName(county)
      ) : null;
      const dynamicRows = await base44.asServiceRole.entities.DirectoryListingRecord.filter({ status: 'active' }, '-published_at', 500);
      const dynamicDuplicate = (dynamicRows || []).find(x =>
        normaliseName(x.name) === normaliseName(clubName) &&
        String(x.listing_type || 'club') === listingType &&
        (category.locationMode !== 'county' || normaliseName(x.county || '') === normaliseName(county))
      );
      const duplicate = staticDuplicate || dynamicDuplicate;
      if (duplicate) {
        return Response.json({ error: 'This listing already appears to be in the RallyHub directory.', existingSlug: duplicate.slug, existingName: duplicate.name }, { status: 409 });
      }

      const now = new Date().toISOString();
      const listingSlug = await uniqueListingSlug(base44, clubName);
      const venueId = category.locationMode === 'county' && primaryVenue ? `venue-${slugify(primaryVenue)}` : null;
      const submittedVenue = venueId ? {
        id: venueId,
        name: primaryVenue,
        shortName: primaryVenue,
        address: address || town || null,
        eircode: venuePostcode || null,
        indoor: null,
        courts: null,
        latitude: null,
        longitude: null,
        mapUrl: null,
        websiteUrl: null,
        playType: null,
      } : null;
      const geocodedVenue = submittedVenue ? await geocodeDirectoryVenue(submittedVenue, { town, county }) : null;
      const publicContact = publishContact ? {
        name: contactName || null,
        phone: contactPhone || null,
        phoneHref: contactPhone ? `tel:${String(contactPhone).replace(/[^+\d]/g, '')}` : null,
        whatsapp: null,
        email: contactEmail || null,
      } : { name: null, phone: null, phoneHref: null, whatsapp: null, email: null };
      const baseListing = {
        id: listingSlug,
        slug: listingSlug,
        name: clubName,
        listingType,
        listingCategoryLabel,
        serviceArea: serviceArea || null,
        sport: 'Pickleball',
        county: county || null,
        town: town || null,
        region: null,
        status: 'active',
        membershipStatus: listingType === 'club' ? 'Contact the club for joining information' : null,
        affiliation: null,
        logoUrl: null,
        website: safePublicUrl(website, 'website'),
        facebook: safePublicUrl(facebook, 'facebook'),
        instagram: safePublicUrl(instagram, 'instagram'),
        waitingListUrl: null,
        joiningCtaLabel: listingType === 'club' ? 'Contact club' : 'Contact listing',
        policyLabel: listingType === 'club' ? 'Club information' : 'Listing information',
        description: listingType === 'club'
          ? `${clubName} is listed in the RallyHub Club Directory for County ${county}. This listing has not yet been claimed and can be updated by an authorised club representative.`
          : `${clubName} is listed in the RallyHub Pickleball Directory under ${listingCategoryLabel || category.label}. This listing has not yet been claimed and can be updated by an authorised representative.`,
        guestPolicy: listingType === 'club' ? 'Contact the club before attending a session.' : null,
        contact: publicContact,
        venues: submittedVenue ? [{ ...submittedVenue, latitude: geocodedVenue?.latitude ?? null, longitude: geocodedVenue?.longitude ?? null }] : [],
        sessions: [],
        source: 'RallyHub admin-curated directory listing',
        sourceCheckedAt: now.slice(0, 10),
      };

      await base44.asServiceRole.entities.DirectoryListingRecord.create({
        slug: listingSlug,
        name: clubName,
        listing_type: listingType,
        listing_category_label: listingCategoryLabel || category.label,
        service_area: serviceArea || null,
        county: county || null,
        sport: 'Pickleball',
        status: 'active',
        visibility: 'public',
        base_json: JSON.stringify(baseListing),
        trusted_contacts_json: JSON.stringify([{ name: contactName || null, role: contactRole || null, email: contactEmail || null, phone: contactPhone || null }]),
        created_by_user_id: user.id,
        published_at: now,
        commercial_status: 'free',
      });

      try {
        await base44.asServiceRole.entities.AuditLog.create({
          tenant_id: String(user.active_tenant_id || 'platform'),
          ...(user.active_club_id ? { club_id: user.active_club_id } : {}),
          user_id: user.id,
          action: 'directory_admin_created_unclaimed',
          entity_type: 'DirectoryListingRecord',
          entity_id: listingSlug,
          scope_type: 'Directory',
          scope_id: listingSlug,
          after_state: JSON.stringify({ clubName, listingType, listingCategoryLabel, serviceArea, county: county || null, contactEmail, contactPhone, notes: notes || null }),
          reason: 'Super Admin pre-populated an unclaimed Directory listing for later authorised representative claim.',
        });
      } catch (auditError) {
        console.warn('Directory admin-create audit failed', auditError?.message || auditError);
      }

      return Response.json({ success: true, status: 'unclaimed', listingSlug });
    }

    if (action === 'submit_new') {
      if (!user.email) return Response.json({ error: 'A verified account email is required' }, { status: 400 });

      const clubName = String(body.clubName || '').trim().slice(0, 180);
      const category = await directoryCategoryConfig(base44, body.listingType || 'club');
      const listingType = category.key;
      const listingCategoryLabel = String(body.listingCategoryLabel || category.pluralLabel || category.label || '').trim().slice(0, 140);
      const serviceArea = String(body.serviceArea || '').trim().slice(0, 180);
      const county = String(body.county || '').trim().slice(0, 100);
      const town = String(body.town || '').trim().slice(0, 120);
      const primaryVenue = String(body.primaryVenue || '').trim().slice(0, 220);
      const address = String(body.address || '').trim().slice(0, 320);
      const venuePostcode = String(body.venuePostcode || '').trim().slice(0, 40);
      const website = String(body.website || '').trim().slice(0, 320);
      const facebook = String(body.facebook || '').trim().slice(0, 320);
      const instagram = String(body.instagram || '').trim().slice(0, 320);
      const claimantName = String(body.claimantName || user.full_name || user.display_name || '').trim().slice(0, 160);
      const claimantRole = String(body.claimantRole || (listingType === 'club' ? '' : 'Organiser / provider')).trim().slice(0, 160);
      const claimantPhone = String(body.claimantPhone || '').trim().slice(0, 80);
      const publishContact = body.publishContact !== false;
      const networkUpdatesOptIn = body.networkUpdatesOptIn === true;
      const notes = String(body.notes || '').trim().slice(0, 1500);

      if (!clubName) return Response.json({ error: 'Listing name is required' }, { status: 400 });
      if (category.locationMode === 'county' && !county) return Response.json({ error: 'County is required for clubs and places to play' }, { status: 400 });
      if (!claimantName) return Response.json({ error: 'Your name is required' }, { status: 400 });
      if (listingType === 'club' && !claimantRole) return Response.json({ error: 'Your role or connection to the listing is required' }, { status: 400 });
      if (listingType === 'club' && !claimantPhone) return Response.json({ error: 'Your mobile number is required' }, { status: 400 });

      const staticDuplicate = listingType === 'club' ? directoryVerificationIndex.find(x =>
        normaliseName(x.name) === normaliseName(clubName) &&
        normaliseName(x.county || '') === normaliseName(county)
      ) : null;
      const dynamicRows = await base44.asServiceRole.entities.DirectoryListingRecord.filter(listingType === 'club' ? { status: 'active' } : { status: 'active', listing_type: listingType }, '-published_at', 500);
      const dynamicDuplicate = (dynamicRows || []).find(x =>
        normaliseName(x.name) === normaliseName(clubName) &&
        String(x.listing_type || 'club') === listingType &&
        (category.locationMode !== 'county' || normaliseName(x.county || '') === normaliseName(county))
      );
      const duplicate = staticDuplicate || dynamicDuplicate;
      if (duplicate) {
        return Response.json({
          error: 'This listing already appears to be in the RallyHub directory.',
          existingSlug: duplicate.slug,
          existingName: duplicate.name,
        }, { status: 409 });
      }

      const existingRequests = await base44.asServiceRole.entities.DirectoryListingRequest.filter({ claimant_user_id: user.id });
      const samePending = existingRequests.find(x => x.status === 'pending' && normaliseName(x.club_name) === normaliseName(clubName) && String(x.listing_type || 'club') === listingType);
      if (samePending) {
        return Response.json({ success: true, status: 'pending', request: publicListingRequest(samePending) });
      }
      if (!authorisedDirectorySuperAdmin(user) && recentCount(existingRequests, 24) >= 5) {
        return Response.json({ error: 'Too many new listing submissions. Please try again later.' }, { status: 429 });
      }

      const instantNonClubSetup = listingType !== 'club';
      const now = new Date().toISOString();

      if (instantNonClubSetup) {
        const listingSlug = await uniqueListingSlug(base44, clubName);
        const publicContact = publishContact ? {
          name: claimantName || null,
          phone: claimantPhone || null,
          phoneHref: claimantPhone ? `tel:${String(claimantPhone).replace(/[^+\d]/g, '')}` : null,
          whatsapp: claimantPhone ? `https://wa.me/${phoneDigits(claimantPhone).replace(/^0/, '353')}` : null,
          email: user.email || null,
        } : { name: null, phone: null, phoneHref: null, whatsapp: null, email: null };
        const baseListing = {
          id: listingSlug,
          slug: listingSlug,
          name: clubName,
          listingType,
          listingCategoryLabel: listingCategoryLabel || category.label,
          serviceArea: serviceArea || null,
          sport: 'Pickleball',
          county: county || null,
          town: town || null,
          region: null,
          status: 'active',
          membershipStatus: null,
          affiliation: null,
          logoUrl: null,
          website: safePublicUrl(website),
          facebook: safePublicUrl(facebook),
          instagram: safePublicUrl(instagram),
          waitingListUrl: null,
          joiningCtaLabel: 'Contact organiser',
          policyLabel: 'Listing information',
          description: `${clubName} is setting up a ${listingCategoryLabel || category.label} listing on RallyHub. More information is being added.`,
          guestPolicy: null,
          contact: publicContact,
          venues: [],
          sessions: [],
          source: 'Submitted to RallyHub Directory',
          sourceCheckedAt: now.slice(0, 10),
        };
        const request = await base44.asServiceRole.entities.DirectoryListingRequest.create({
          club_name: clubName,
          listing_type: listingType,
          listing_category_label: listingCategoryLabel || category.label,
          service_area: serviceArea || null,
          county: county || null,
          town: town || null,
          primary_venue: primaryVenue || null,
          address: address || null,
          venue_postcode: venuePostcode || null,
          website: website || null,
          facebook: facebook || null,
          instagram: instagram || null,
          claimant_user_id: user.id,
          claimant_name: claimantName,
          claimant_role: claimantRole,
          claimant_email: user.email,
          claimant_phone: claimantPhone || '',
          publish_contact: publishContact,
          network_updates_opt_in: networkUpdatesOptIn,
          network_updates_opted_in_at: networkUpdatesOptIn ? now : null,
          notes: notes || null,
          status: 'approved',
          approved_listing_slug: listingSlug,
          reviewed_by_user_id: user.id,
          reviewed_at: now,
          review_notes: 'Verified-account non-club guided setup created as a private preview until the organiser publishes.',
        });
        await base44.asServiceRole.entities.DirectoryListingRecord.create({
          slug: listingSlug,
          name: clubName,
          listing_type: listingType,
          listing_category_label: listingCategoryLabel || category.label,
          service_area: serviceArea || null,
          county: county || null,
          sport: 'Pickleball',
          status: 'active',
          visibility: 'preview_only',
          base_json: JSON.stringify(baseListing),
          trusted_contacts_json: JSON.stringify([{ name: claimantName || null, role: claimantRole || null, email: user.email || null, phone: claimantPhone || null }]),
          source_request_id: request.id,
          created_by_user_id: user.id,
          published_at: now,
          commercial_status: 'free',
        });
        await grantAccess(base44, {
          listing: { slug: listingSlug, name: clubName },
          userId: user.id,
          claimId: null,
          grantedByUserId: user.id,
          role: 'owner',
          notes: 'Primary Directory Owner created through verified non-club guided setup.',
        });
        await base44.asServiceRole.entities.AuditLog.create({
          tenant_id: 'platform',
          user_id: user.id,
          action: 'directory_nonclub_guided_setup_started',
          entity_type: 'DirectoryListingRecord',
          entity_id: listingSlug,
          scope_type: 'Directory',
          scope_id: listingSlug,
          after_state: JSON.stringify({ listingType, visibility:'preview_only', requestId:request.id }),
          reason: 'Verified organiser started a private non-club Directory listing through guided setup.',
        }).catch(()=>{});
        return Response.json({ success:true, status:'approved', listingSlug, setupDraft:true, request:publicListingRequest(request) });
      }

      const request = await base44.asServiceRole.entities.DirectoryListingRequest.create({
        club_name: clubName,
        listing_type: listingType,
        listing_category_label: listingCategoryLabel || category.label,
        service_area: serviceArea || null,
        county: county || null,
        town: town || null,
        primary_venue: primaryVenue || null,
        address: address || null,
        venue_postcode: venuePostcode || null,
        website: website || null,
        facebook: facebook || null,
        instagram: instagram || null,
        claimant_user_id: user.id,
        claimant_name: claimantName,
        claimant_role: claimantRole,
        claimant_email: user.email,
        claimant_phone: claimantPhone,
        publish_contact: publishContact,
        network_updates_opt_in: networkUpdatesOptIn,
        network_updates_opted_in_at: networkUpdatesOptIn ? now : null,
        notes: notes || null,
        status: 'pending',
      });

      await sendAdminDirectoryEmail(base44, {
        user,
        kind: 'new_club_review',
        contextId: request.id,
        subject: `[RallyHub Directory] New ${listingCategoryLabel || category.label} submission — ${clubName}`,
        body: `A new listing has been submitted for the RallyHub Directory.\n\nType: ${listingCategoryLabel || category.label}\nListing: ${clubName}\nCounty: ${county || '(not applicable)'}\nService area / destination: ${serviceArea || '(not supplied)'}\nTown / area: ${town || '(not supplied)'}\nPrimary venue: ${primaryVenue || '(not applicable)'}\nAddress: ${address || '(not supplied)'}\nEircode / postcode: ${venuePostcode || '(not supplied)'}\n\nSubmitted by: ${claimantName}\nRole: ${claimantRole}\nEmail: ${user.email}\nMobile: ${claimantPhone}\nUse submitted details as public listing contact: ${publishContact ? 'Yes' : 'No'}\nNetwork updates: ${networkUpdatesOptIn ? 'Opted in' : 'No'}\n\nWebsite: ${website || '(none)'}\nFacebook: ${facebook || '(none)'}\nInstagram: ${instagram || '(none)'}\n\nNotes: ${notes || '(none)'}\n\nReview this request in RallyHub Admin → Directory Claims.\nhttps://rallyhub.ie/app/admin?tab=directory`,
      });

      return Response.json({ success: true, status: 'pending', request: publicListingRequest(request) });
    }

    if (action === 'new_status') {
      const requests = await base44.asServiceRole.entities.DirectoryListingRequest.filter({ claimant_user_id: user.id }, '-created_date', 1);
      const latest = requests?.[0] || null;
      const publicRequest = publicListingRequest(latest);
      if (latest?.status === 'approved' && latest?.approved_listing_slug) {
        const stillPublished = await resolveListing(base44, latest.approved_listing_slug);
        if (!stillPublished) return Response.json({ success: true, request: { ...publicRequest, status: 'removed' } });
      }
      return Response.json({ success: true, request: publicRequest });
    }

    if (action === 'accept_coach_invitation') {
      // Direct, category-specific guided ownership: a verified signed-in email PLUS
      // the single-use, unexpired secret is required. This never authorises tenant access.
      const listingSlug = String(body.listingSlug || '').trim().slice(0,180);
      const inviteToken = String(body.inviteToken || '').trim().slice(0,200);
      if (!listingSlug || !inviteToken) return Response.json({error:'Secure coaching invitation required'},{status:400});
      const listing = await resolveListing(base44,listingSlug);
      if (!listing || !['coach','coaching'].includes(String(listing.listingType||'').toLowerCase())) return Response.json({error:'This invitation is not for a coaching profile'},{status:403});
      const userEmail = normaliseEmail(user.email);
      if (!userEmail) return Response.json({error:'Sign in using the email address that received your invitation'},{status:403});
      const tokenHash=await hashInviteToken(inviteToken);
      const matches=await base44.asServiceRole.entities.DirectoryClaimInvitation.filter({listing_slug:listingSlug,token_hash:tokenHash});
      const invitation=matches?.[0]||null;
      if (!invitation || invitation.channel!=='email' || invitation.access_role!=='owner' || normaliseEmail(invitation.contact_email)!==userEmail) {
        return Response.json({error:'This coaching invitation is not valid for your signed-in email'},{status:403});
      }
      const existing=await base44.asServiceRole.entities.DirectoryListingAccess.filter({listing_slug:listingSlug,user_id:user.id,status:'active'});
      if (invitation.status==='used' && invitation.used_by_user_id===user.id && existing?.length) return Response.json({success:true,hasAccess:true,listingSlug,alreadyClaimed:true});
      if (invitation.status!=='pending') return Response.json({error:'This coaching invitation has already been used or cancelled'},{status:403});
      if (!invitation.expires_at || Date.parse(invitation.expires_at)<Date.now()) return Response.json({error:'This coaching invitation has expired. Please ask RallyHub for a new invitation.'},{status:403});
      const otherOwners=await base44.asServiceRole.entities.DirectoryListingAccess.filter({listing_slug:listingSlug,status:'active'});
      if ((otherOwners||[]).some((access:any)=>access.role==='owner'&&access.user_id!==user.id)) return Response.json({error:'This coaching profile already has a verified owner. Contact RallyHub.'},{status:409});
      await grantAccess(base44,{listing,userId:user.id,role:'owner',grantedByUserId:invitation.created_by_user_id||null,notes:'Email-bound, one-time trusted coach invitation accepted; Directory scope only.'});
      const now=new Date().toISOString();
      await base44.asServiceRole.entities.DirectoryClaimInvitation.update(invitation.id,{status:'used',used_by_user_id:user.id,used_at:now});
      await base44.asServiceRole.entities.DirectoryListingAudit.create({listing_slug:listingSlug,user_id:user.id,action:'coach_secure_invitation_accepted',occurred_at:now,after_json:JSON.stringify({invitationId:invitation.id,role:'owner',method:'email_token'})}).catch(()=>{});
      return Response.json({success:true,hasAccess:true,listingSlug});
    }

    if (action === 'status') {
      const listingSlug = String(body.listingSlug || '').trim();
      const listing = await resolveListing(base44, listingSlug);
      if (!listing) return Response.json({ error: 'Directory listing not found' }, { status: 404 });
      const inviteToken = String(body.inviteToken || '').trim().slice(0, 200);
      let secureInvitation:any = null;
      if (inviteToken) {
        try {
          const tokenHash = await hashInviteToken(inviteToken);
          const invitations = await base44.asServiceRole.entities.DirectoryClaimInvitation.filter({
            listing_slug: listingSlug,
            token_hash: tokenHash,
            status: 'pending',
          });
          const invitation = invitations?.[0] || null;
          if (invitation && invitation.expires_at && Date.parse(invitation.expires_at) >= Date.now()) {
            secureInvitation = {
              contactName: invitation.contact_name || null,
              contactPhone: invitation.contact_phone || null,
              contactEmail: invitation.contact_email || null,
              channel: invitation.channel || null,
            };
          }
        } catch {}
      }
      const [claims, accesses, allListingAccesses] = await Promise.all([
        base44.asServiceRole.entities.DirectoryClaim.filter({ listing_slug: listingSlug, claimant_user_id: user.id }),
        base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug: listingSlug, user_id: user.id }),
        base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug: listingSlug, status: 'active' }),
      ]);
      const latest = [...claims].sort((a, b) => String(b.created_date || '').localeCompare(String(a.created_date || '')))[0] || null;
      const access = accesses.find(x => x.status === 'active') || null;
      return Response.json({
        success: true,
        listing: { slug: listing.slug, name: listing.name, listingType: listing.listingType || listing.listing_type || 'club', verificationStatus: allListingAccesses?.length ? 'verified' : 'unclaimed' },
        claim: publicClaim(latest),
        hasAccess: !!access,
        accessRole: access?.role || null,
        canManageAccess: authorisedDirectorySuperAdmin(user) || access?.role === 'owner',
        canControlListingVisibility: authorisedDirectorySuperAdmin(user),
        secureInvitation,
      });
    }

    if (action === 'send_claim_invite') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const listingSlug = String(body.listingSlug || '').trim();
      const contactEmail = normaliseEmail(body.contactEmail || '').slice(0, 240);
      const contactName = String(body.contactName || '').trim().slice(0, 160);
      if (!listingSlug) return Response.json({ error: 'listingSlug required' }, { status: 400 });
      const listing = await resolveListing(base44, listingSlug);
      if (!listing) return Response.json({ error: 'Directory listing not found' }, { status: 404 });
      const anyAccess = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug: listingSlug, status: 'active' });
      if (anyAccess?.length) return Response.json({ error: 'This listing has already been claimed.' }, { status: 409 });
      if (!contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return Response.json({ error: 'A valid club contact email is required' }, { status: 400 });
      const coachSpecific=['coach','coaching'].includes(String(listing.listingType||listing.listing_type||'').toLowerCase());
      const coachOverrideText=String(body.coachOverrideText||'').trim();
      const coachOverrideSubject=String(body.coachOverrideSubject||'').trim();
      if(coachSpecific){
        const endpoints=await base44.asServiceRole.entities.DirectoryContactEndpoint.filter({listing_slug:listingSlug,status:'active'},'-updated_date',10);
        const verified=(endpoints||[]).find((e:any)=>normaliseEmail(e.email)===contactEmail);
        if(!verified)return Response.json({error:'Coach recipient must match a currently verified private Directory email.'},{status:400});
        if(coachOverrideText && (!['{{CONTACT_NAME}}','{{LISTING_NAME}}','{{CLAIM_LINK}}'].every(t=>coachOverrideText.includes(t)) || coachOverrideText.length>11000))return Response.json({error:'Personalised message must retain required fields and fit size limits.'},{status:400});
        if(coachOverrideSubject.length>180)return Response.json({error:'Subject too long'},{status:400});
      } else if(coachOverrideText||coachOverrideSubject)return Response.json({error:'Coach-only overrides are not permitted on other listings.'},{status:400});
      if(String(listing.listingType||listing.listing_type||'').toLowerCase()==='equipment'){
        const actual=(await base44.asServiceRole.entities.DirectoryContactEndpoint.filter({listing_slug:listingSlug,status:'active'},'-updated_date',10))||[];
        if(!actual.some((e:any)=>normaliseEmail(e.email)===contactEmail))return Response.json({error:'Supplier recipient must match the verified private contact.'},{status:400});
        const waiting=await base44.asServiceRole.entities.DirectoryClaimInvitation.filter({listing_slug:listingSlug,status:'pending'},'-created_date',20);
        if((waiting||[]).some((e:any)=>e.access_role==='owner' && normaliseEmail(e.contact_email)===contactEmail && (!e.expires_at||Date.parse(e.expires_at)>Date.now())))return Response.json({error:'Supplier already has an active invitation. Resend requires a separate controlled action.'},{status:409});
      }



      if (['coach','coaching'].includes(String(listing.listingType||listing.listing_type||'').toLowerCase())) {
        const outstanding=await base44.asServiceRole.entities.DirectoryClaimInvitation.filter({listing_slug:listingSlug,status:'pending'},'-created_date',30);
        const existingOwner=(outstanding||[]).find((item:any)=>item.access_role==='owner' && normaliseEmail(item.contact_email)===contactEmail && (!item.expires_at||Date.parse(item.expires_at)>Date.now()));
        if (existingOwner) return Response.json({error:'A coach invitation is already awaiting acceptance; use the existing invitation or a controlled resend.'},{status:409});
      }
      const records = await base44.asServiceRole.entities.DirectoryListingRecord.filter({ slug: listingSlug, status: 'active' }, '-published_at', 5);
      const record = records?.[0];
      if (record) {
        let trusted:any[] = [];
        try { trusted = record.trusted_contacts_json ? JSON.parse(record.trusted_contacts_json) : []; } catch { trusted = []; }
        const currentPhone = String(body.contactPhone || '').trim().slice(0, 80);
        const retained = (Array.isArray(trusted) ? trusted : []).filter((item:any) => normaliseEmail(item?.email) !== contactEmail);
        retained.unshift({ name: contactName || null, email: contactEmail, phone: currentPhone || null });
        await base44.asServiceRole.entities.DirectoryListingRecord.update(record.id, { trusted_contacts_json: JSON.stringify(retained.slice(0, 10)) });
      }

      try {
        const contactPhone = String(body.contactPhone || '').trim().slice(0, 80);
        const previousInvites = await base44.asServiceRole.entities.DirectoryClaimInvitation.filter({ listing_slug: listingSlug, status: 'pending' }, '-created_date', 50);
        for (const row of previousInvites || []) {
          const sameEmail = contactEmail && normaliseEmail(row.contact_email) === contactEmail;
          const samePhone = contactPhone && row.contact_phone && phoneLooksSame(row.contact_phone, contactPhone);
          if (row.access_role === 'owner' && (sameEmail || samePhone)) {
            await base44.asServiceRole.entities.DirectoryClaimInvitation.update(row.id, { status: 'revoked' });
          }
        }
        const invitation = await createTrustedClaimInvitation(base44, {
          listing,
          user,
          contactName,
          contactEmail,
          contactPhone,
          channel: 'email',
          accessRole: 'owner',
        });
        const result = await sendClaimInviteEmail(base44, { user, listing, contactEmail, contactName, claimUrl: invitation.claimUrl, customText:coachSpecific?coachOverrideText:'', customSubject:coachSpecific?coachOverrideSubject:'' });
        if (!result.sent) return Response.json({ error: result.error || 'Could not send claim invitation.' }, { status: result.limited ? 429 : 502 });
        return Response.json({ success: true, sent: true, email: result.to, claimUrl: result.claimUrl, expiresAt: invitation.expiresAt });
      } catch (emailError) {
        console.warn('Directory claim invitation failed', emailError?.message || emailError);
        return Response.json({ error: 'Could not send the claim invitation right now.' }, { status: 502 });
      }
    }

    if (action === 'create_claim_invite') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const listingSlug = String(body.listingSlug || '').trim();
      const contactName = String(body.contactName || '').trim().slice(0, 160);
      const contactEmail = normaliseEmail(body.contactEmail || '').slice(0, 240);
      const contactPhone = String(body.contactPhone || '').trim().slice(0, 80);
      if (!listingSlug) return Response.json({ error: 'listingSlug required' }, { status: 400 });
      if (!contactPhone && !contactEmail) return Response.json({ error: 'A trusted email or mobile number is required' }, { status: 400 });
      const listing = await resolveListing(base44, listingSlug);
      if (!listing) return Response.json({ error: 'Directory listing not found' }, { status: 404 });
      const anyAccess = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug: listingSlug, status: 'active' });
      if (anyAccess?.length) return Response.json({ error: 'This listing has already been claimed.' }, { status: 409 });

      const records = await base44.asServiceRole.entities.DirectoryListingRecord.filter({ slug: listingSlug, status: 'active' }, '-published_at', 5);
      const record = records?.[0];
      if (record) {
        let trusted:any[] = [];
        try { trusted = record.trusted_contacts_json ? JSON.parse(record.trusted_contacts_json) : []; } catch { trusted = []; }
        const retained = (Array.isArray(trusted) ? trusted : []).filter((item:any) =>
          !(contactEmail && normaliseEmail(item?.email) === contactEmail) &&
          !(contactPhone && item?.phone && phoneLooksSame(item.phone, contactPhone))
        );
        retained.unshift({ name: contactName || null, email: contactEmail || null, phone: contactPhone || null });
        await base44.asServiceRole.entities.DirectoryListingRecord.update(record.id, { trusted_contacts_json: JSON.stringify(retained.slice(0, 10)) });
      }

      const inviteChannel = String(body.channel || 'whatsapp') === 'email' ? 'email' : 'whatsapp';
      const previousInvites = await base44.asServiceRole.entities.DirectoryClaimInvitation.filter({ listing_slug: listingSlug, status: 'pending' }, '-created_date', 50);
      for (const row of previousInvites || []) {
        const sameEmail = contactEmail && normaliseEmail(row.contact_email) === contactEmail;
        const samePhone = contactPhone && row.contact_phone && phoneLooksSame(row.contact_phone, contactPhone);
        if (row.access_role === 'owner' && (sameEmail || samePhone)) {
          await base44.asServiceRole.entities.DirectoryClaimInvitation.update(row.id, { status: 'revoked' });
        }
      }

      const invitation = await createTrustedClaimInvitation(base44, {
        listing,
        user,
        contactName,
        contactEmail,
        contactPhone,
        channel: inviteChannel,
        accessRole: 'owner',
      });
      try {
        await base44.asServiceRole.entities.DirectoryListingAudit.create({
          listing_slug: listingSlug,
          user_id: user.id,
          action: 'access_invited',
          occurred_at: new Date().toISOString(),
          after_json: JSON.stringify({ role: 'owner', channel: inviteChannel, email: contactEmail || null, phone: contactPhone || null, expiresAt: invitation.expiresAt }),
        });
      } catch (auditError) {
        console.warn('Directory owner invitation audit write failed', auditError?.message || auditError);
      }
      return Response.json({ success: true, channel: inviteChannel, invitationId: invitation.id, claimUrl: invitation.claimUrl, expiresAt: invitation.expiresAt });
    }


    if (action === 'prepare_resend_invitation') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const invitationId = String(body.invitationId || '').trim();
      const rows = await base44.asServiceRole.entities.DirectoryClaimInvitation.filter({ id: invitationId });
      const previous = rows?.[0];
      if (!previous) return Response.json({ error: 'Invitation not found' }, { status: 404 });
      const listing = await resolveListing(base44, previous.listing_slug);
      if (!listing) return Response.json({ error: 'Directory listing not found' }, { status: 404 });
      if (previous.status === 'pending') await base44.asServiceRole.entities.DirectoryClaimInvitation.update(previous.id, { status: 'revoked' });
      const invitation = await createTrustedClaimInvitation(base44, {
        listing, user,
        contactName: previous.contact_name || '', contactEmail: previous.contact_email || '', contactPhone: previous.contact_phone || '',
        channel: previous.channel === 'whatsapp' ? 'whatsapp' : 'email', accessRole: previous.access_role === 'editor' ? 'editor' : 'owner'
      });
      return Response.json({ success: true, invitationId: invitation.id, channel: previous.channel, accessRole: previous.access_role, contactName: previous.contact_name, contactEmail: previous.contact_email, contactPhone: previous.contact_phone, listingSlug: listing.slug, clubName: listing.name, claimUrl: invitation.claimUrl, expiresAt: invitation.expiresAt });
    }

    if (action === 'send_prepared_invitation_email') {
      const invitationId = String(body.invitationId || '').trim();
      const rows = await base44.asServiceRole.entities.DirectoryClaimInvitation.filter({ id: invitationId });
      const invitation = rows?.[0];
      if (!invitation || invitation.status !== 'pending') return Response.json({ error: 'Prepared invitation not found' }, { status: 404 });
      if (!authorisedDirectorySuperAdmin(user) && String(invitation.created_by_user_id || '') !== String(user.id)) return Response.json({ error: 'You cannot send this invitation' }, { status: 403 });
      const listing = await resolveListing(base44, invitation.listing_slug);
      if (!listing) return Response.json({ error: 'Directory listing not found' }, { status: 404 });
      const result = await sendClaimInviteEmail(base44, {
        user, listing, contactEmail: invitation.contact_email, contactName: invitation.contact_name,
        claimUrl: String(body.claimUrl || ''), accessRole: invitation.access_role,
        customText: String(body.message || '').slice(0, 12000), customSubject: String(body.subject || '').slice(0, 180)
      });
      if (!result.sent) return Response.json({ error: result.error || 'Could not send invitation.' }, { status: result.limited ? 429 : 502 });
      return Response.json({ success: true, sent: true, email: result.to });
    }


    if (action === 'access_list') {
      const listingSlug = String(body.listingSlug || '').trim();
      if (!listingSlug) return Response.json({ error: 'listingSlug required' }, { status: 400 });
      const ownAccess = authorisedDirectorySuperAdmin(user) ? null : (await base44.asServiceRole.entities.DirectoryListingAccess.filter({
        listing_slug: listingSlug, user_id: user.id, status: 'active'
      }))[0] || null;
      if (!authorisedDirectorySuperAdmin(user) && !ownAccess) return Response.json({ error: 'Directory access required' }, { status: 403 });

      const accesses = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug: listingSlug, status: 'active' }, 'granted_at', 50);
      // User directory enrichment must not break access management if the SDK's
      // broad User.list lookup is unavailable or rate limited. Never relax the
      // listing permission gate above; use only authorised access records.
      let users:any[] = [];
      const warnings:string[] = [];
      try {
        users = await base44.asServiceRole.entities.User.list('-created_date', 500) || [];
      } catch (lookupError) {
        console.warn('directoryClaim access_list: optional user lookup failed', String(lookupError?.message || lookupError));
        warnings.push('User names are temporarily unavailable. Access permissions remain unchanged.');
      }
      const userMap = new Map((users || []).map((row:any) => [String(row.id), row]));
      const canManageAccess = authorisedDirectorySuperAdmin(user) || ownAccess?.role === 'owner';
      const people = (accesses || []).map((row:any) => {
        const person = userMap.get(String(row.user_id));
        const isCurrentUser = String(row.user_id) === String(user.id);
        return {
          id: row.id,
          userId: row.user_id,
          role: row.role === 'owner' ? 'owner' : 'editor',
          name: person?.full_name || person?.display_name || person?.email || (isCurrentUser ? (user.full_name || user.display_name || user.email || 'You') : 'Directory user'),
          email: canManageAccess || isCurrentUser ? (person?.email || null) : null,
          grantedAt: row.granted_at || null,
          isCurrentUser,
        };
      });
      let pendingInvitations:any[] = [];
      if (canManageAccess) {
        let invitations:any[] = [];
        try {
          invitations = await base44.asServiceRole.entities.DirectoryClaimInvitation.filter({ listing_slug: listingSlug, status: 'pending' }, '-created_date', 30) || [];
        } catch (inviteError) {
          console.warn('directoryClaim access_list: optional invitations lookup failed', String(inviteError?.message || inviteError));
          warnings.push('Pending invitations could not be loaded. No invitation records were changed.');
        }
        pendingInvitations = (invitations || [])
          .filter((row:any) => row.access_role === 'editor' && (!row.expires_at || Date.parse(row.expires_at) >= Date.now()))
          .map((row:any) => ({
            id: row.id,
            name: row.contact_name || null,
            email: row.contact_email || null,
            phone: row.contact_phone || null,
            expiresAt: row.expires_at || null,
          }));
      }
      return Response.json({ success: true, people, pendingInvitations, canManageAccess, partialData: warnings.length > 0, warnings });
    }

    if (action === 'invite_editor') {
      const listingSlug = String(body.listingSlug || '').trim();
      const contactName = String(body.contactName || '').trim().slice(0, 160);
      const contactEmail = normaliseEmail(body.contactEmail || '').slice(0, 240);
      const contactPhone = String(body.contactPhone || '').trim().slice(0, 80);
      const inviteChannel = String(body.channel || 'email') === 'whatsapp' ? 'whatsapp' : 'email';
      if (!listingSlug) return Response.json({ error: 'listingSlug required' }, { status: 400 });
      if (inviteChannel === 'email' && (!contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))) return Response.json({ error: 'A valid email address is required for an email invitation.' }, { status: 400 });
      if (inviteChannel === 'whatsapp' && !contactPhone) return Response.json({ error: 'A mobile number is required for a WhatsApp invitation.' }, { status: 400 });

      const ownerAccess = authorisedDirectorySuperAdmin(user) ? null : (await base44.asServiceRole.entities.DirectoryListingAccess.filter({
        listing_slug: listingSlug, user_id: user.id, status: 'active'
      }))[0] || null;
      if (!authorisedDirectorySuperAdmin(user) && ownerAccess?.role !== 'owner') return Response.json({ error: 'Only the Primary Owner can invite Directory Editors.' }, { status: 403 });

      const listing = await resolveListing(base44, listingSlug);
      if (!listing) return Response.json({ error: 'Directory listing not found' }, { status: 404 });

      if (contactEmail) {
        const users = await base44.asServiceRole.entities.User.filter({ email: contactEmail });
        const targetUser = users?.[0] || null;
        if (targetUser) {
          const existing = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug: listingSlug, user_id: targetUser.id, status: 'active' });
          if (existing?.length) return Response.json({ error: 'That person already has access to this listing.' }, { status: 409 });
        }
      }

      const previousInvites = await base44.asServiceRole.entities.DirectoryClaimInvitation.filter({ listing_slug: listingSlug, status: 'pending' }, '-created_date', 50);
      for (const row of previousInvites || []) {
        const sameEmail = contactEmail && normaliseEmail(row.contact_email) === contactEmail;
        const samePhone = contactPhone && row.contact_phone && phoneLooksSame(row.contact_phone, contactPhone);
        if (row.access_role === 'editor' && (sameEmail || samePhone)) {
          await base44.asServiceRole.entities.DirectoryClaimInvitation.update(row.id, { status: 'revoked' });
        }
      }

      const invitation = await createTrustedClaimInvitation(base44, {
        listing, user, contactName, contactEmail, contactPhone, channel: inviteChannel, accessRole: 'editor'
      });
      if (inviteChannel === 'email' && !body.prepareOnly) {
        const result = await sendClaimInviteEmail(base44, {
          user, listing, contactEmail, contactName, claimUrl: invitation.claimUrl, accessRole: 'editor'
        });
        if (!result.sent) return Response.json({ error: result.error || 'Could not send editor invitation.' }, { status: result.limited ? 429 : 502 });
      }

      await base44.asServiceRole.entities.DirectoryListingAudit.create({
        listing_slug: listingSlug,
        user_id: user.id,
        action: 'access_invited',
        occurred_at: new Date().toISOString(),
        after_json: JSON.stringify({ role: 'editor', channel: inviteChannel, email: contactEmail || null, phone: contactPhone || null, expiresAt: invitation.expiresAt }),
      });
      return Response.json({ success: true, channel: inviteChannel, invitationId: invitation.id, email: contactEmail || null, phone: contactPhone || null, claimUrl: invitation.claimUrl, expiresAt: invitation.expiresAt });
    }

    if (action === 'revoke_editor') {
      const listingSlug = String(body.listingSlug || '').trim();
      const accessId = String(body.accessId || '').trim();
      if (!listingSlug || !accessId) return Response.json({ error: 'listingSlug and accessId required' }, { status: 400 });

      const ownerAccess = authorisedDirectorySuperAdmin(user) ? null : (await base44.asServiceRole.entities.DirectoryListingAccess.filter({
        listing_slug: listingSlug, user_id: user.id, status: 'active'
      }))[0] || null;
      if (!authorisedDirectorySuperAdmin(user) && ownerAccess?.role !== 'owner') return Response.json({ error: 'Only the Primary Owner can remove Directory Editors.' }, { status: 403 });

      const matches = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ id: accessId });
      const target = matches?.[0];
      if (!target || target.listing_slug !== listingSlug || target.status !== 'active') return Response.json({ error: 'Active access record not found.' }, { status: 404 });
      if (target.role === 'owner') return Response.json({ error: 'The Primary Owner cannot be removed through the editor-management screen.' }, { status: 409 });

      const now = new Date().toISOString();
      await base44.asServiceRole.entities.DirectoryListingAccess.update(target.id, {
        status: 'revoked', revoked_by_user_id: user.id, revoked_at: now,
        notes: [target.notes, 'Delegated Directory Editor access revoked by Primary Owner or RallyHub Super Admin.'].filter(Boolean).join(' '),
      });
      await base44.asServiceRole.entities.DirectoryListingAudit.create({
        listing_slug: listingSlug,
        user_id: user.id,
        action: 'access_revoked',
        occurred_at: now,
        before_json: JSON.stringify({ accessId: target.id, userId: target.user_id, role: target.role }),
        after_json: JSON.stringify({ status: 'revoked' }),
      });
      return Response.json({ success: true, status: 'revoked' });
    }

    if (action === 'coach_invitation_template_get' || action === 'coach_invitation_template_save' || action === 'coach_invitation_template_approve') {
      if(!authorisedDirectorySuperAdmin(user))return Response.json({error:'Directory super-admin access required'},{status:403});
      const purpose='directory_claim_coaching';
      const [approvedRows,draftRows]=await Promise.all([
        base44.asServiceRole.entities.CommunicationTemplate.filter({owner_scope:'platform',purpose,status:'approved'},'-updated_date',5),
        base44.asServiceRole.entities.CommunicationTemplate.filter({owner_scope:'platform',purpose,status:'draft'},'-updated_date',5)
      ]);
      const approved=approvedRows?.[0]||null;
      const draft=draftRows?.[0]||null;
      if(action==='coach_invitation_template_get')return Response.json({success:true,approved:approved?{id:approved.id,version:approved.version,subject:approved.subject_template,body:approved.plain_text_template}:null,draft:draft?{id:draft.id,version:draft.version,subject:draft.subject_template,body:draft.plain_text_template}:null});
      if(action==='coach_invitation_template_save'){
        if(!approved)return Response.json({error:'Approved master template missing.'},{status:409});
        const subject=String(body.subject||'').trim();
        const message=String(body.message||'').trim();
        if(!subject||subject.length>180||!message||message.length>11000)return Response.json({error:'Enter a valid subject and message (maximum 180/11000 characters).'},{status:400});
        for(const token of ['{{CONTACT_NAME}}','{{LISTING_NAME}}','{{CLAIM_LINK}}'])if(!message.includes(token))return Response.json({error:'Required template field missing: '+token},{status:400});
        if(/\b14 coaches\b/i.test(message))return Response.json({error:'Do not include a fixed audience count.'},{status:400});
        const fields={subject_template:subject,plain_text_template:message,version:String(Date.now())+'-draft',status:'draft',module:'Directory',name:approved.name,owner_scope:'platform',purpose,channel_templates:approved.channel_templates||{},merge_schema:approved.merge_schema||{}};
        const stored=draft?await base44.asServiceRole.entities.CommunicationTemplate.update(draft.id,fields):await base44.asServiceRole.entities.CommunicationTemplate.create(fields);
        const id=stored?.id||draft?.id;
        return Response.json({success:true,id,status:'draft',message:'Saved as draft in Communications Centre. Nothing sent.'});
      }
      if(!draft)return Response.json({error:'Save a draft before approving.'},{status:409});
      if(String(body.draftId||'')!==String(draft.id))return Response.json({error:'Draft changed. Reload and review the latest version.'},{status:409});
      for(const token of ['{{CONTACT_NAME}}','{{LISTING_NAME}}','{{CLAIM_LINK}}'])if(!String(draft.plain_text_template||'').includes(token))return Response.json({error:'Draft missing '+token},{status:400});
      const now=new Date().toISOString();
      await base44.asServiceRole.entities.CommunicationTemplate.update(draft.id,{status:'approved',approved_at:now,approved_by_user_id:user.id,version:String(draft.version||'reviewed').replace(/-draft$/,'')});
      if(approved && approved.id!==draft.id)await base44.asServiceRole.entities.CommunicationTemplate.update(approved.id,{status:'retired'});
      return Response.json({success:true,status:'approved',message:'New approved Communications Centre template is active; previous version retired. No email sent.'});
    }

    if (action === 'preview_coach_invitation') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({error:'Directory super-admin access required'},{status:403});
      const listingSlug=String(body.listingSlug||'').trim();
      const record=(await base44.asServiceRole.entities.DirectoryListingRecord.filter({slug:listingSlug,listing_type:'coach',status:'active'},'-updated_date',5))?.[0];
      if(!record || record.visibility!=='public' || /test|preview/i.test(String(record.slug||'')+' '+String(record.name||'')))return Response.json({error:'Eligible coach listing not found'},{status:404});
      const claimed=(await base44.asServiceRole.entities.DirectoryListingAccess.filter({listing_slug:listingSlug,status:'active'},'-created_date',5))?.length;
      if(claimed)return Response.json({error:'Coach listing already claimed'},{status:409});
      const endpoint=(await base44.asServiceRole.entities.DirectoryContactEndpoint.filter({listing_slug:listingSlug,status:'active'},'-updated_date',10))?.find((e:any)=>normaliseEmail(e.email));
      if(!endpoint)return Response.json({error:'No verified coach email'},{status:400});
      const invites=await base44.asServiceRole.entities.DirectoryClaimInvitation.filter({listing_slug:listingSlug,status:'pending'},'-created_date',20);
      if((invites||[]).some((i:any)=>i.access_role==='owner' && (!i.expires_at||Date.parse(i.expires_at)>Date.now())))return Response.json({error:'Coach already has a pending invitation'},{status:409});
      const listing=await resolveListing(base44,listingSlug);
      if(!listing)return Response.json({error:'Listing unavailable'},{status:404});
      const contactName=String(endpoint.contact_name||record.name||'').trim();
      const dummyLink='https://rallyhub.ie/directory/'+encodeURIComponent(listingSlug)+'/claim?invite=PREVIEW-ONLY-NOT-A-REAL-LINK';
      const customText=String(body.customText||'').trim().slice(0,11000);
      const customSubject=String(body.customSubject||'').trim().slice(0,180);
      if(customText && !['{{CONTACT_NAME}}','{{LISTING_NAME}}','{{CLAIM_LINK}}'].every(token=>customText.includes(token)))return Response.json({error:'Preserve {{CONTACT_NAME}}, {{LISTING_NAME}} and {{CLAIM_LINK}} when editing.'},{status:400});
      const result=await sendClaimInviteEmail(base44,{user,listing,contactName,contactEmail:endpoint.email,claimUrl:dummyLink,customText,customSubject,previewOnly:true});
      const approved=(await base44.asServiceRole.entities.CommunicationTemplate.filter({owner_scope:'platform',purpose:'directory_claim_coaching',status:'approved'},'-updated_date',5))?.[0];
      return Response.json({success:true,subject:result.subject,to:result.to,contactName,html:result.htmlBody,text:result.textBody,rawBody:customText||approved?.plain_text_template||'',rawSubject:customSubject||approved?.subject_template||'',templateVersion:approved?.version||'',template:'directory_claim_coaching',previewOnly:true});
    }

    if (action === 'list_supplier_invitation_candidates' || action === 'preview_supplier_invitation' || action === 'approve_supplier_invitation_template') {
      if(!authorisedDirectorySuperAdmin(user))return Response.json({error:'Directory super-admin access required'},{status:403});
      const allowed=['pickleballeire','celtic-pickleball','prism-pickleball'];
      const purpose='directory_suppliers_invitation';
      if(action==='approve_supplier_invitation_template'){
        const template=(await base44.asServiceRole.entities.CommunicationTemplate.filter({owner_scope:'platform',purpose,status:'draft'},'-updated_date',5))?.[0];
        if(!template || String(body.templateId||'')!==String(template.id))return Response.json({error:'Supplier draft has changed. Refresh the preview before approval.'},{status:409});
        if(!['{{CONTACT_NAME}}','{{LISTING_NAME}}','{{CLAIM_LINK}}'].every(token=>String(template.plain_text_template||'').includes(token)))return Response.json({error:'Required invitation placeholders missing'},{status:400});
        const approvedRows=await base44.asServiceRole.entities.CommunicationTemplate.filter({owner_scope:'platform',purpose,status:'approved'},'-updated_date',5);
        await base44.asServiceRole.entities.CommunicationTemplate.update(template.id,{status:'approved',approved_at:new Date().toISOString(),approved_by_user_id:user.id});
        for(const previous of approvedRows||[])if(previous.id!==template.id)await base44.asServiceRole.entities.CommunicationTemplate.update(previous.id,{status:'retired'});
        return Response.json({success:true,approved:true,message:'Supplier template approved in Communications Centre. No email sent.'});
      }
      const [records,endpoints,accesses,invitations,approvedTemplates,drafts]=await Promise.all([
        base44.asServiceRole.entities.DirectoryListingRecord.filter({listing_type:'equipment',status:'active'},'-updated_date',40),
        base44.asServiceRole.entities.DirectoryContactEndpoint.filter({status:'active'},'-updated_date',150),
        base44.asServiceRole.entities.DirectoryListingAccess.filter({status:'active'},'-created_date',200),
        base44.asServiceRole.entities.DirectoryClaimInvitation.filter({status:'pending'},'-created_date',150),
        base44.asServiceRole.entities.CommunicationTemplate.filter({owner_scope:'platform',purpose,status:'approved'},'-updated_date',5),
        base44.asServiceRole.entities.CommunicationTemplate.filter({owner_scope:'platform',purpose,status:'draft'},'-updated_date',5),
      ]);
      const approved=approvedTemplates?.[0]||null;
      const draft=drafts?.[0]||null;
      const candidates=allowed.map(slug=>{
        const record=(records||[]).find((r:any)=>r.slug===slug && r.visibility==='public');
        if(!record)return null;
        const endpoint=(endpoints||[]).find((r:any)=>r.listing_slug===slug && normaliseEmail(r.email));
        const claimed=(accesses||[]).some((r:any)=>r.listing_slug===slug);
        const invited=(invitations||[]).some((r:any)=>r.listing_slug===slug && r.access_role==='owner' && (!r.expires_at||Date.parse(r.expires_at)>Date.now()));
        return {slug,name:record.name,contactName:String(endpoint?.contact_name||'').trim(),contactEmail:normaliseEmail(endpoint?.email||''),status:claimed?'claimed':invited?'invited':endpoint?'ready':'no_email'};
      }).filter(Boolean);
      if(action==='list_supplier_invitation_candidates')return Response.json({success:true,candidates,template:{id:(approved||draft)?.id||null,status:approved?'approved':draft?'draft':'missing',version:(approved||draft)?.version||'',subject:(approved||draft)?.subject_template||''}});
      const slug=String(body.listingSlug||'');
      const candidate=candidates.find((c:any)=>c.slug===slug);
      if(!candidate||candidate.status!=='ready')return Response.json({error:'Supplier invitation is not eligible for preview'},{status:409});
      const listing=await resolveListing(base44,slug);
      if(!listing)return Response.json({error:'Supplier listing unavailable'},{status:404});
      const template=approved||draft;
      if(!template)return Response.json({error:'Supplier invitation template missing from Communications Centre'},{status:409});
      const dummyLink='https://rallyhub.ie/directory/'+encodeURIComponent(slug)+'/claim?invite=PREVIEW-ONLY-NOT-A-REAL-LINK';
      const rendered=await sendClaimInviteEmail(base44,{user,listing,contactEmail:candidate.contactEmail,contactName:candidate.contactName||'there',claimUrl:dummyLink,previewOnly:true,previewCategoryDraft:!approved});
      return Response.json({success:true,previewOnly:true,to:rendered.to,subject:rendered.subject,html:rendered.htmlBody,text:rendered.textBody,template:{id:template.id,status:approved?'approved':'draft',version:template.version},sampleName:candidate.name});
    }

    if (action === 'list_coach_invitation_candidates') {
      // Private Directory mailing queue. Never expose trusted addresses in public APIs.
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error:'Directory super-admin access required' }, { status:403 });
      const [records,endpoints,accesses,invitations] = await Promise.all([
        base44.asServiceRole.entities.DirectoryListingRecord.filter({listing_type:'coach',status:'active'},'-updated_date',100),
        base44.asServiceRole.entities.DirectoryContactEndpoint.list('-updated_date',250),
        base44.asServiceRole.entities.DirectoryListingAccess.list('-created_date',500),
        base44.asServiceRole.entities.DirectoryClaimInvitation.list('-created_date',300),
      ]);
      const candidates = (records||[])
        .filter((record:any)=> record.visibility==='public' && !/test|preview/i.test(String(record.slug||'')+' '+String(record.name||'')))
        .map((record:any)=>{
          const slug=String(record.slug||'');
          const endpoint=(endpoints||[]).find((e:any)=>e.listing_slug===slug && e.status==='active' && normaliseEmail(e.email));
          const invites=(invitations||[]).filter((e:any)=>e.listing_slug===slug && e.access_role==='owner');
          const sent=invites.find((e:any)=>e.status==='pending'||e.status==='used') || null;
          const claimed=(accesses||[]).some((e:any)=>e.listing_slug===slug && e.status==='active');
          const contactEmail=normaliseEmail(endpoint?.email||'');
          const contactName=String(endpoint?.contact_name||record.name||'').trim();
          const inviteStatus=claimed?'claimed':sent?.status==='used'?'accepted':sent?'invited':contactEmail?'ready':'no_email';
          return {slug,name:record.name,contactName,contactEmail,inviteStatus,expiresAt:sent?.expires_at||null};
        })
        .filter((row:any)=>row.slug)
        .sort((a:any,b:any)=>String(a.name).localeCompare(String(b.name),'en',{sensitivity:'base'}));
      return Response.json({success:true,candidates,count:candidates.length});
    }

    if (action === 'admin_coach_review') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const slug=String(body.listingSlug||'').trim();
      const scope={status:'active',listing_type:'coach',...(slug?{slug}:{})};
      const listingRecords=await base44.asServiceRole.entities.DirectoryListingRecord.filter(scope,'-published_at',slug?1:200);
      const slugs=(listingRecords||[]).map(row=>row.slug).filter(Boolean);
      const listingProfiles=!slug&&slugs.length?await base44.asServiceRole.entities.DirectoryListingProfile.filter({listing_slug:{$in:slugs},status:'active'},'-updated_at',300):[];
      return Response.json({success:true,listingRecords:listingRecords||[],listingProfiles:listingProfiles||[]});
    }

    if (action === 'list_admin') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const [claims, accesses, listingRequests, listingRecords, listingProfiles, invitations] = await Promise.all([
        base44.asServiceRole.entities.DirectoryClaim.list('-created_date', 300),
        base44.asServiceRole.entities.DirectoryListingAccess.list('-created_date', 1000),
        base44.asServiceRole.entities.DirectoryListingRequest.list('-created_date', 300),
        base44.asServiceRole.entities.DirectoryListingRecord.list('-published_at', 500),
        base44.asServiceRole.entities.DirectoryListingProfile.list('-updated_at', 500),
        base44.asServiceRole.entities.DirectoryClaimInvitation.list('-created_date', 300),
      ]);
      // Admin listing is a read-only reporting action. Do not mutate/harden user
      // accounts while loading Directory Admin; one bad legacy account must never
      // make all Directory counts collapse to the static seed fallback.
      return Response.json({ success: true, claims, accesses, listingRequests, listingRecords, listingProfiles, invitations });
    }

    if (action === 'send_welcome_email') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const accessId = String(body.accessId || '').trim();
      if (!accessId) return Response.json({ error: 'accessId required' }, { status: 400 });
      const accesses = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ id: accessId });
      const access = accesses?.[0] || null;
      if (!access || access.status !== 'active') return Response.json({ error: 'Active Directory access not found' }, { status: 404 });
      const listing = await resolveListing(base44, access.listing_slug);
      if (!listing) return Response.json({ error: 'Directory listing not found' }, { status: 404 });
      const users = await base44.asServiceRole.entities.User.filter({ id: access.user_id });
      const targetUser = users?.[0] || null;
      if (!targetUser) return Response.json({ error: 'Directory user account not found' }, { status: 404 });

      let recipientName = targetUser.full_name || targetUser.display_name || '';
      let recipientEmail = targetUser.email || '';
      if (!recipientName || !recipientEmail) {
        const claims = await base44.asServiceRole.entities.DirectoryClaim.filter({ listing_slug: access.listing_slug }, '-created_date', 100);
        const matchingClaim = (claims || []).find(c => String(c.claimant_user_id || '') === String(access.user_id || '')) || null;
        recipientName = recipientName || matchingClaim?.claimant_name || '';
        recipientEmail = recipientEmail || matchingClaim?.claimant_email || '';
      }
      const sent = await sendDirectoryWelcomeEmail(base44, { listing, recipientName, recipientEmail });
      if (!sent.sent) return Response.json({ error: sent.error || 'Welcome email could not be sent.' }, { status: 400 });
      return Response.json({ success: true, sent: true, to: sent.to, subject: sent.subject });
    }

    if (action === 'admin_update_pending_claim_identity') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const claimId = String(body.claimId || '').trim();
      const fullName = String(body.fullName || '').trim().slice(0, 160);
      const mobile = String(body.mobile || '').trim().slice(0, 80);
      if (!claimId) return Response.json({ error: 'claimId required' }, { status: 400 });
      if (!looksLikePersonalFullName(fullName)) {
        return Response.json({ error: 'Enter the person’s real full name (first name and surname).' }, { status: 400 });
      }
      if (!looksLikeUsableMobile(mobile)) {
        return Response.json({ error: 'Enter a valid private mobile / WhatsApp number.' }, { status: 400 });
      }
      const claims = await base44.asServiceRole.entities.DirectoryClaim.filter({ id: claimId });
      const claim = claims?.[0] || null;
      if (!claim || claim.status !== 'pending') return Response.json({ error: 'Pending Directory claim not found' }, { status: 404 });
      const listing = await resolveListing(base44, claim.listing_slug);
      if (!listing) return Response.json({ error: 'Directory listing not found' }, { status: 404 });

      const trustedContacts = listing.contacts || [];
      const emailMatch = trustedContacts.some(c => normaliseEmail(c.email) && normaliseEmail(c.email) === normaliseEmail(claim.claimant_email));
      const nameMatch = trustedContacts.some(c => normaliseName(c.name) && normaliseName(c.name) === normaliseName(fullName));
      const phoneMatch = trustedContacts.some(c => c.phone && phoneLooksSame(c.phone, mobile));

      const confirmedAt = new Date().toISOString();
      await base44.asServiceRole.entities.DirectoryClaim.update(claim.id, {
        claimant_name: fullName,
        claimant_phone: mobile,
        email_match: emailMatch,
        name_match: nameMatch,
        phone_match: phoneMatch,
        match_method: 'admin_identity_confirmed',
        identity_admin_confirmed_by_user_id: user.id,
        identity_admin_confirmed_at: confirmedAt,
      });
      if (claim.claimant_user_id) {
        const users = await base44.asServiceRole.entities.User.filter({ id: claim.claimant_user_id });
        const targetUser = users?.[0] || null;
        if (targetUser) {
          await base44.asServiceRole.entities.User.update(targetUser.id, {
            full_name: fullName,
            directory_mobile: mobile,
          });
        }
      }
      try {
        await base44.asServiceRole.entities.AuditLog.create({
          tenant_id: 'platform',
          user_id: user.id,
          action: 'directory_pending_identity_corrected',
          entity_type: 'DirectoryClaim',
          entity_id: claim.id,
          scope_type: 'DirectoryListing',
          scope_id: claim.listing_slug,
          after_state: JSON.stringify({ fullName, mobile, emailMatch, nameMatch, phoneMatch }),
          reason: 'Super Admin corrected private verification details after independently confirming the claimant identity. Approval remains a separate action.',
        });
      } catch {}
      const refreshedClaims = await base44.asServiceRole.entities.DirectoryClaim.filter({ id: claim.id });
      return Response.json({
        success: true,
        claim: refreshedClaims?.[0] || {
          ...claim,
          claimant_name: fullName,
          claimant_phone: mobile,
          email_match: emailMatch,
          name_match: nameMatch,
          phone_match: phoneMatch,
          match_method: 'admin_identity_confirmed',
          identity_admin_confirmed_by_user_id: user.id,
          identity_admin_confirmed_at: confirmedAt,
        },
      });
    }

    if (action === 'update_verified_identity') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const accessId = String(body.accessId || '').trim();
      const fullName = String(body.fullName || '').trim().slice(0, 160);
      const mobile = String(body.mobile || '').trim().slice(0, 80);
      if (!accessId) return Response.json({ error: 'accessId required' }, { status: 400 });
      if (!looksLikePersonalFullName(fullName)) {
        return Response.json({ error: 'Enter the person’s real full name (first name and surname).' }, { status: 400 });
      }
      if (!looksLikeUsableMobile(mobile)) {
        return Response.json({ error: 'Enter a valid private mobile / WhatsApp number.' }, { status: 400 });
      }
      const accesses = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ id: accessId });
      const access = accesses?.[0] || null;
      if (!access || access.status !== 'active') return Response.json({ error: 'Active Directory access not found' }, { status: 404 });
      const users = await base44.asServiceRole.entities.User.filter({ id: access.user_id });
      const targetUser = users?.[0] || null;
      if (!targetUser) return Response.json({ error: 'Directory user account not found' }, { status: 404 });

      await base44.asServiceRole.entities.User.update(targetUser.id, {
        full_name: fullName,
        directory_mobile: mobile,
      });

      const claims = await base44.asServiceRole.entities.DirectoryClaim.filter({
        listing_slug: access.listing_slug,
        claimant_user_id: access.user_id,
      }, '-created_date', 50);
      const latestClaim = claims?.[0] || null;
      if (latestClaim && (typeof body.publicNameOptOut === 'boolean' || typeof body.publicPhoneOptOut === 'boolean')) {
        await base44.asServiceRole.entities.DirectoryClaim.update(latestClaim.id, {
          ...(typeof body.publicNameOptOut === 'boolean' ? { public_name_opt_out: body.publicNameOptOut } : {}),
          ...(typeof body.publicPhoneOptOut === 'boolean' ? { public_phone_opt_out: body.publicPhoneOptOut } : {}),
        });
      }

      try {
        await base44.asServiceRole.entities.AuditLog.create({
          tenant_id: 'platform',
          user_id: user.id,
          action: 'directory_verified_identity_updated',
          entity_type: 'User',
          entity_id: targetUser.id,
          scope_type: 'DirectoryListing',
          scope_id: access.listing_slug,
          after_state: JSON.stringify({ fullName, mobile, accessId }),
          reason: 'Super Admin corrected the private verified Directory contact identity.',
        });
      } catch {}

      return Response.json({ success: true, userId: targetUser.id, fullName, mobile, email: targetUser.email || null });
    }

    if (action === 'directory_broadcast_email') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const subject = String(body.subject || '').trim().slice(0, 180);
      const message = String(body.message || '').trim().slice(0, 6000);
      const audience = body.audience === 'opted_in' ? 'opted_in' : 'service';
      const testOnly = body.testOnly === true;
      if (!subject) return Response.json({ error: 'Broadcast subject is required' }, { status: 400 });
      if (!message) return Response.json({ error: 'Broadcast message is required' }, { status: 400 });

      const escapeHtml = (value = '') => String(value || '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#039;');

      if (testOnly) {
        const to = normaliseEmail(user.email || '');
        if (!to) return Response.json({ error: 'Your admin account has no email address for the test send.' }, { status: 400 });
        const testText = message
          .replaceAll('{{first_name}}', String(user.full_name || 'Brian').split(/\s+/)[0])
          .replaceAll('{{name}}', String(user.full_name || 'Brian'))
          .replaceAll('{{clubs}}', 'Test Directory clubs');
        const finalTestText = normaliseDirectorySignatureText(testText);
        const testHtmlBody = await rallyHubEmailShellUsingTemplate(base44,'directory_broadcast',{
          title: subject,
          preheader: 'Test preview of a RallyHub Directory email',
          content: textToBrandedHtml(finalTestText),
          footerNote: 'RallyHub Directory',
        });
        await sendWithConfiguredEmailTransport(
          base44,
          { scopeType: 'platform', purpose: 'directory' },
          {
            to,
            subject: `[TEST] ${subject}`,
            textBody: finalTestText,
            htmlBody: testHtmlBody,
          },
        );
        return Response.json({ success: true, testOnly: true, sent: 1, to });
      }

      const [accesses, users, claims] = await Promise.all([
        base44.asServiceRole.entities.DirectoryListingAccess.filter({ status: 'active' }, '-granted_at', 500),
        base44.asServiceRole.entities.User.list('-created_date', 500),
        base44.asServiceRole.entities.DirectoryClaim.list('-created_date', 500),
      ]);
      const usersById = new Map((users || []).map((row:any) => [String(row.id), row]));
      const accessByUser = new Map();
      for (const access of accesses || []) {
        const key = String(access.user_id || '');
        if (!key) continue;
        if (!accessByUser.has(key)) accessByUser.set(key, []);
        accessByUser.get(key).push(access);
      }
      const latestClaimByUser = new Map();
      for (const claim of claims || []) {
        const key = String(claim.claimant_user_id || '');
        if (key && !latestClaimByUser.has(key)) latestClaimByUser.set(key, claim);
      }

      const recipients = [];
      for (const [userId, userAccesses] of accessByUser.entries()) {
        const target = usersById.get(userId);
        const email = normaliseEmail(target?.email || '');
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
        const latestClaim = latestClaimByUser.get(userId);
        if (audience === 'opted_in' && latestClaim?.network_updates_opt_in !== true) continue;
        const clubs = [...new Set((userAccesses || []).map((access:any) => String(access.listing_name_snapshot || access.listing_slug || '').trim()).filter(Boolean))];
        recipients.push({ userId, email, name: String(target?.full_name || target?.display_name || '').trim(), clubs });
      }

      const uniqueRecipients = [...new Map(recipients.map(row => [row.email, row])).values()].slice(0, 300);
      let sent = 0;
      let failed = 0;
      const failures = [];
      for (let i = 0; i < uniqueRecipients.length; i += 5) {
        const batch = uniqueRecipients.slice(i, i + 5);
        const results = await Promise.all(batch.map(async recipient => {
          const firstName = recipient.name.split(/\s+/)[0] || 'there';
          const personalised = message
            .replaceAll('{{first_name}}', firstName)
            .replaceAll('{{name}}', recipient.name || firstName)
            .replaceAll('{{clubs}}', recipient.clubs.join(', ') || 'your Directory listing');
          const finalPersonalised = normaliseDirectorySignatureText(personalised);
          const htmlBody = await rallyHubEmailShellUsingTemplate(base44,'directory_broadcast',{
            title: subject,
            preheader: 'RallyHub Directory update',
            content: textToBrandedHtml(finalPersonalised),
            footerNote: 'RallyHub Directory',
          });
          try {
            await sendWithConfiguredEmailTransport(
              base44,
              { scopeType: 'platform', purpose: 'directory' },
              {
                to: recipient.email,
                subject,
                textBody: finalPersonalised,
                htmlBody,
              },
            );
            return { ok: true };
          } catch (error) {
            return { ok: false, email: recipient.email, error: error?.message || 'Send failed' };
          }
        }));
        for (const result of results) {
          if (result.ok) sent += 1;
          else {
            failed += 1;
            if (failures.length < 10) failures.push({ email: result.email, error: result.error });
          }
        }
      }

      try {
        await base44.asServiceRole.entities.AuditLog.create({
          tenant_id: 'platform',
          user_id: user.id,
          action: 'directory_contact_broadcast_sent',
          entity_type: 'DirectoryListingAccess',
          entity_id: 'verified-directory-contacts',
          scope_type: 'DirectoryBroadcast',
          scope_id: audience,
          after_state: JSON.stringify({ subject, audience, recipientCount: uniqueRecipients.length, sent, failed }),
          reason: 'Super Admin sent a Directory contact broadcast email.',
        });
      } catch {}

      return Response.json({
        success: true,
        audience,
        recipientCount: uniqueRecipients.length,
        sent,
        failed,
        failures,
      });
    }

    if (action === 'review') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const claimId = String(body.claimId || '').trim();
      const decision = String(body.decision || '').trim();
      const reviewNotes = String(body.reviewNotes || '').trim().slice(0, 1500);
      if (!claimId || !['approved', 'rejected'].includes(decision)) {
        return Response.json({ error: 'Valid claimId and decision required' }, { status: 400 });
      }
      const claims = await base44.asServiceRole.entities.DirectoryClaim.filter({ id: claimId });
      const claim = claims[0];
      if (!claim) return Response.json({ error: 'Claim not found' }, { status: 404 });
      if (body.expectedClaimantUserId !== undefined &&
          (body.expectedClaimantUserId !== claim.claimant_user_id || claim.status !== 'pending')) {
        return Response.json({ error: 'This listing claim changed. Review the current claim before making a decision.' }, { status: 409 });
      }
      if (decision === 'approved' && claim.status === 'approved') {
        const existingAccess = await base44.asServiceRole.entities.DirectoryListingAccess.filter({
          listing_slug: claim.listing_slug,
          user_id: claim.claimant_user_id,
          status: 'active',
        });
        return Response.json({
          success: true,
          status: 'approved',
          alreadyApproved: true,
          accessId: existingAccess?.[0]?.id || null,
          welcomeEmail: { sent: 0, skipped: true, alreadySent: true },
        });
      }
      const listing = await resolveListing(base44, claim.listing_slug);
      if (!listing) return Response.json({ error: 'Directory listing not found' }, { status: 404 });
      if (decision === 'approved') {
        if (!looksLikePersonalFullName(claim.claimant_name)) {
          return Response.json({ error: 'This claim cannot be approved until the claimant provides their own full name (first name and surname), not a club or role label.' }, { status: 409 });
        }
        if (!looksLikeUsableMobile(claim.claimant_phone)) {
          return Response.json({ error: 'This claim cannot be approved until the claimant provides a valid mobile number for identity verification.' }, { status: 409 });
        }
      }

      await base44.asServiceRole.entities.DirectoryClaim.update(claim.id, {
        status: decision,
        match_method: decision === 'approved' ? 'admin_approved' : claim.match_method,
        reviewed_by_user_id: user.id,
        reviewed_at: new Date().toISOString(),
        review_notes: reviewNotes || null,
      });

      let welcomeEmail = null;
      if (decision === 'approved') {
        const existingListingAccess = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug: claim.listing_slug, status: 'active' });
        await grantAccess(base44, {
          listing,
          userId: claim.claimant_user_id,
          claimId: claim.id,
          grantedByUserId: user.id,
          role: existingListingAccess?.length ? 'editor' : 'owner',
          notes: reviewNotes || 'Manually verified by RallyHub administrator.',
        });
        await closeResolvedPendingInvitations(base44, {
          claim,
          userId: claim.claimant_user_id,
        });
        welcomeEmail = await trySendDirectoryWelcomeEmailOnce(base44, {
          listing,
          recipientName: claim.claimant_name,
          recipientEmail: claim.claimant_email,
        });
      }
      return Response.json({ success: true, status: decision, welcomeEmail });
    }

    if (action === 'approve_invitation') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const invitationId = String(body.invitationId || '').trim();
      if (!invitationId) return Response.json({ error: 'invitationId required' }, { status: 400 });
      const invitations = await base44.asServiceRole.entities.DirectoryClaimInvitation.filter({ id: invitationId });
      const invitation = invitations?.[0];
      if (!invitation || invitation.status !== 'pending') return Response.json({ error: 'Pending invitation not found' }, { status: 404 });
      const listing = await resolveListing(base44, invitation.listing_slug);
      if (!listing) return Response.json({ error: 'Directory listing not found' }, { status: 404 });

      const claims = await base44.asServiceRole.entities.DirectoryClaim.filter({ listing_slug: invitation.listing_slug }, '-created_date', 100);
      const matchingClaim = (claims || []).find(claim =>
        claim.status === 'pending' &&
        (String(claim.claimant_user_id || '') === String(invitation.used_by_user_id || '') ||
          (invitation.contact_email && normaliseEmail(claim.claimant_email) === normaliseEmail(invitation.contact_email)) ||
          (invitation.contact_phone && phoneLooksSame(claim.claimant_phone, invitation.contact_phone)) ||
          (invitation.contact_name && normaliseName(claim.claimant_name) === normaliseName(invitation.contact_name)))
      ) || null;

      let targetUserId = invitation.used_by_user_id || matchingClaim?.claimant_user_id || null;
      if (!targetUserId && invitation.contact_email) {
        const users = await base44.asServiceRole.entities.User.filter({ email: normaliseEmail(invitation.contact_email) });
        targetUserId = users?.[0]?.id || null;
      }
      if (!targetUserId) {
        return Response.json({ error: 'This person needs to open the secure claim link and sign in once before you can approve owner access.' }, { status: 409 });
      }

      const targetUsers = await base44.asServiceRole.entities.User.filter({ id: targetUserId });
      const targetUser = targetUsers?.[0] || null;
      const verificationName = matchingClaim?.claimant_name || targetUser?.full_name || targetUser?.display_name || '';
      const verificationPhone = matchingClaim?.claimant_phone || targetUser?.directory_mobile || '';
      if (!looksLikePersonalFullName(verificationName)) {
        return Response.json({ error: 'This Directory invitation cannot be approved until the person provides their own full name (first name and surname).' }, { status: 409 });
      }
      if (!looksLikeUsableMobile(verificationPhone)) {
        return Response.json({ error: 'This Directory invitation cannot be approved until the person provides a valid mobile number for identity verification.' }, { status: 409 });
      }

      const now = new Date().toISOString();
      const existingListingAccess = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug: invitation.listing_slug, status: 'active' });
      const grantedRole = invitation.access_role === 'editor' || existingListingAccess?.length ? 'editor' : 'owner';
      const access = await grantAccess(base44, {
        listing,
        userId: targetUserId,
        claimId: matchingClaim?.id || null,
        grantedByUserId: user.id,
        role: grantedRole,
        notes: `Manually approved from pending ${grantedRole === 'owner' ? 'owner' : 'editor'} invitation by RallyHub administrator.`,
      });
      if (matchingClaim) {
        await base44.asServiceRole.entities.DirectoryClaim.update(matchingClaim.id, {
          status: 'approved',
          match_method: 'admin_approved_invitation',
          reviewed_by_user_id: user.id,
          reviewed_at: now,
          review_notes: 'Approved from pending directory invitation.',
        });
      }
      await base44.asServiceRole.entities.DirectoryClaimInvitation.update(invitation.id, {
        status: 'used',
        used_by_user_id: targetUserId,
        used_at: now,
      });
      await base44.asServiceRole.entities.DirectoryListingAudit.create({
        listing_slug: invitation.listing_slug,
        user_id: user.id,
        action: grantedRole === 'owner' ? 'owner_assigned' : 'access_granted',
        occurred_at: now,
        after_json: JSON.stringify({ role: grantedRole, source: 'admin_approved_invitation', accessId: access?.id || null, targetUserId }),
      });
      const welcomeEmail = await trySendDirectoryWelcomeEmailOnce(base44, {
        listing,
        recipientName: matchingClaim?.claimant_name || invitation.contact_name || targetUser?.full_name || targetUser?.display_name || '',
        recipientEmail: matchingClaim?.claimant_email || invitation.contact_email || targetUser?.email || '',
      });
      return Response.json({ success: true, status: 'approved', role: grantedRole, accessId: access?.id || null, welcomeEmail });
    }

    if (action === 'review_new') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const requestId = String(body.requestId || '').trim();
      const decision = String(body.decision || '').trim();
      const reviewNotes = String(body.reviewNotes || '').trim().slice(0, 1500);
      if (!requestId || !['approved', 'rejected'].includes(decision)) {
        return Response.json({ error: 'Valid requestId and decision required' }, { status: 400 });
      }
      const requests = await base44.asServiceRole.entities.DirectoryListingRequest.filter({ id: requestId });
      const request = requests[0];
      if (!request) return Response.json({ error: 'Directory listing request not found' }, { status: 404 });
      const now = new Date().toISOString();

      if (decision === 'rejected') {
        await base44.asServiceRole.entities.DirectoryListingRequest.update(request.id, {
          status: 'rejected',
          reviewed_by_user_id: user.id,
          reviewed_at: now,
          review_notes: reviewNotes || null,
        });
        return Response.json({ success: true, status: 'rejected' });
      }

      if (request.status === 'approved' && request.approved_listing_slug) {
        return Response.json({ success: true, status: 'approved', listingSlug: request.approved_listing_slug });
      }

      const category = await directoryCategoryConfig(base44, request.listing_type || 'club');
      const listingType = category.key;
      const listingCategoryLabel = request.listing_category_label || category.pluralLabel || category.label;
      const dynamicRows = await base44.asServiceRole.entities.DirectoryListingRecord.filter({ status: 'active' }, '-published_at', 500);
      const duplicate = (dynamicRows || []).find(x =>
        normaliseName(x.name) === normaliseName(request.club_name) &&
        String(x.listing_type || 'club') === listingType &&
        (category.locationMode !== 'county' || normaliseName(x.county || '') === normaliseName(request.county || ''))
      );
      const listingSlug = duplicate?.slug || await uniqueListingSlug(base44, request.club_name);
      const listing = { slug: listingSlug, name: request.club_name, county: request.county || null, listingType, listingCategoryLabel, serviceArea: request.service_area || null };

      if (!duplicate) {
        const venueId = category.locationMode === 'county' && request.primary_venue ? `venue-${slugify(request.primary_venue)}` : null;
        const submittedVenue = venueId ? {
          id: venueId,
          name: request.primary_venue,
          shortName: request.primary_venue,
          address: request.address || request.town || null,
          eircode: request.venue_postcode || null,
          indoor: null,
          courts: null,
          latitude: null,
          longitude: null,
          mapUrl: null,
          websiteUrl: null,
          playType: null,
        } : null;
        const geocodedVenue = submittedVenue ? await geocodeDirectoryVenue(submittedVenue, { town: request.town, county: request.county }) : null;
        const baseListing = {
          id: listingSlug,
          slug: listingSlug,
          name: request.club_name,
          listingType,
          listingCategoryLabel,
          serviceArea: request.service_area || null,
          sport: 'Pickleball',
          county: request.county || null,
          town: request.town || null,
          region: null,
          status: 'active',
          membershipStatus: listingType === 'club' ? 'Contact the club for joining information' : null,
          affiliation: null,
          logoUrl: null,
          website: safePublicUrl(request.website, 'website'),
          facebook: safePublicUrl(request.facebook, 'facebook'),
          instagram: safePublicUrl(request.instagram, 'instagram'),
          waitingListUrl: null,
          joiningCtaLabel: listingType === 'club' ? 'Contact club' : 'Contact listing',
          policyLabel: listingType === 'club' ? 'Club information' : 'Listing information',
          description: listingType === 'club'
            ? `${request.club_name} is a pickleball club or group in County ${request.county}. The verified club representative is completing this listing.`
            : `${request.club_name} is a ${listingCategoryLabel || category.label} listing in the RallyHub Pickleball Directory.`,
          guestPolicy: listingType === 'club' ? 'Contact the club before attending a session.' : null,
          contact: request.publish_contact === true ? {
            name: request.claimant_name || null,
            phone: request.claimant_phone || null,
            phoneHref: request.claimant_phone ? `tel:${String(request.claimant_phone).replace(/[^+\d]/g, '')}` : null,
            whatsapp: null,
            email: request.claimant_email || null,
          } : { name: null, phone: null, phoneHref: null, whatsapp: null, email: null },
          venues: submittedVenue ? [{
            ...submittedVenue,
            latitude: geocodedVenue?.latitude ?? null,
            longitude: geocodedVenue?.longitude ?? null,
          }] : [],
          sessions: [],
          source: 'Submitted to RallyHub Directory',
          sourceCheckedAt: now.slice(0, 10),
        };
        await base44.asServiceRole.entities.DirectoryListingRecord.create({
          slug: listingSlug,
          name: request.club_name,
          listing_type: listingType,
          listing_category_label: listingCategoryLabel,
          service_area: request.service_area || null,
          county: request.county || null,
          sport: 'Pickleball',
          status: 'active',
          visibility: listingType === 'club' ? 'public' : 'preview_only',
          base_json: JSON.stringify(baseListing),
          trusted_contacts_json: JSON.stringify([{ name: request.claimant_name, email: request.claimant_email, phone: request.claimant_phone }]),
          source_request_id: request.id,
          created_by_user_id: request.claimant_user_id,
          published_at: now,
          commercial_status: 'free',
        });
      }

      const access = await grantAccess(base44, {
        listing,
        userId: request.claimant_user_id,
        claimId: null,
        grantedByUserId: user.id,
        role: 'owner',
        notes: reviewNotes || 'New directory listing approved and submitter verified as Primary Directory Owner.',
      });

      await base44.asServiceRole.entities.DirectoryListingRequest.update(request.id, {
        status: 'approved',
        approved_listing_slug: listingSlug,
        reviewed_by_user_id: user.id,
        reviewed_at: now,
        review_notes: reviewNotes || null,
      });
      const welcomeEmail = await trySendDirectoryWelcomeEmailOnce(base44, {
        listing,
        recipientName: request.claimant_name,
        recipientEmail: request.claimant_email,
      });
      return Response.json({ success: true, status: 'approved', listingSlug, accessId: access?.id || null, welcomeEmail });
    }

    if (action === 'set_visibility') {
      const listingSlug = String(body.listingSlug || '').trim();
      const visibility = String(body.visibility || '').trim();
      if (!listingSlug || !['public','preview_only'].includes(visibility)) return Response.json({ error:'listingSlug and valid visibility required' }, { status:400 });
      const records = await base44.asServiceRole.entities.DirectoryListingRecord.filter({ slug:listingSlug, status:'active' }, '-published_at', 5);
      const record = records?.[0];
      if (!record) return Response.json({ error:'Active database-backed listing not found' }, { status:404 });
      const isSuperAdmin=authorisedDirectorySuperAdmin(user);
      let setup:any={};try{setup=JSON.parse(record.setup_json||'{}')||{}}catch{}
      if (!isSuperAdmin) {
        const accessRows = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug:listingSlug, user_id:user.id, status:'active' });
        const owner = accessRows?.find((row:any)=>row.role === 'owner');
        // Owners may publish their own initial non-club setup, never remove a
        // listing or reverse a super-admin visibility hold.
        if (!owner || String(record.listing_type || 'club') === 'club' || visibility !== 'public' || setup.adminVisibilityHold===true)
          return Response.json({ error:'Only a Directory super-admin can hide or restore this listing.' }, { status:403 });
      }
      const before = record.visibility || 'public';
      const updatedSetup=isSuperAdmin?{...setup,adminVisibilityHold:visibility==='preview_only'}:setup;
      await base44.asServiceRole.entities.DirectoryListingRecord.update(record.id, { visibility,setup_json:JSON.stringify(updatedSetup) });
      const now = new Date().toISOString();
      try {
        await base44.asServiceRole.entities.DirectoryListingAudit.create({ listing_slug:listingSlug, user_id:user.id, action:'listing_visibility_changed', occurred_at:now, before_json:JSON.stringify({ visibility:before }), after_json:JSON.stringify({ visibility,adminVisibilityHold:updatedSetup.adminVisibilityHold===true }) });
      } catch (auditError) { console.warn('Directory visibility audit write failed', auditError?.message || auditError); }
      return Response.json({ success:true, listingSlug, visibility });
    }

    if (action === 'archive_listing') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const listingSlug = String(body.listingSlug || '').trim();
      if (!listingSlug) return Response.json({ error: 'listingSlug required' }, { status: 400 });

      // Only database-backed listings can be removed here. Curated seed listings are
      // deliberately protected from accidental deletion through this admin workflow.
      const records = await base44.asServiceRole.entities.DirectoryListingRecord.filter({ slug: listingSlug, status: 'active' }, '-published_at', 5);
      const record = records?.[0];
      if (!record) return Response.json({ error: 'Published directory listing not found or cannot be removed here' }, { status: 404 });

      const now = new Date().toISOString();
      await base44.asServiceRole.entities.DirectoryListingRecord.update(record.id, { status: 'archived',visibility:'preview_only' });

      const profiles = await base44.asServiceRole.entities.DirectoryListingProfile.filter({ listing_slug: listingSlug, status: 'active' }, '-updated_at', 20);
      for (const profile of profiles || []) {
        await base44.asServiceRole.entities.DirectoryListingProfile.update(profile.id, { status: 'archived', updated_at: now, updated_by_user_id: user.id });
      }

      // Preserve existing owner/editor permissions. Archiving hides content; it
      // must not silently destroy identity links or access grants.

      try {
        await base44.asServiceRole.entities.DirectoryListingAudit.create({
          listing_slug: listingSlug,
          user_id: user.id,
          action: 'listing_archived',
          occurred_at: now,
          before_json: record.base_json || JSON.stringify({ name: record.name, county: record.county }),
          after_json: JSON.stringify({ status: 'archived', removed_at: now }),
        });
      } catch (auditError) {
        console.warn('Directory listing archive audit write failed', auditError?.message || auditError);
      }

      return Response.json({ success: true, status: 'archived', listingSlug });
    }

    if (action === 'restore_listing') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({error:'Directory super-admin access required'},{status:403});
      const listingSlug=String(body.listingSlug||'').trim();
      if(!listingSlug)return Response.json({error:'listingSlug required'},{status:400});
      const rows=await base44.asServiceRole.entities.DirectoryListingRecord.filter({slug:listingSlug,status:'archived'},'-published_at',5);
      const record=rows?.[0];
      if(!record)return Response.json({error:'Archived database listing not found'},{status:404});
      let setup:any={};try{setup=JSON.parse(record.setup_json||'{}')||{}}catch{}
      await base44.asServiceRole.entities.DirectoryListingRecord.update(record.id,{status:'active',visibility:'preview_only',setup_json:JSON.stringify({...setup,adminVisibilityHold:true})});
      const profiles=await base44.asServiceRole.entities.DirectoryListingProfile.filter({listing_slug:listingSlug,status:'archived'},'-updated_at',30);
      for(const profile of profiles||[])await base44.asServiceRole.entities.DirectoryListingProfile.update(profile.id,{status:'active',updated_at:new Date().toISOString(),updated_by_user_id:user.id});
      await base44.asServiceRole.entities.DirectoryListingAudit.create({listing_slug:listingSlug,user_id:user.id,action:'listing_restored_to_hidden',occurred_at:new Date().toISOString(),before_json:JSON.stringify({status:'archived'}),after_json:JSON.stringify({status:'active',visibility:'preview_only'})}).catch(()=>{});
      return Response.json({success:true,status:'active',visibility:'preview_only',listingSlug});
    }

    if (action === 'revoke') {
      if (!authorisedDirectorySuperAdmin(user)) return Response.json({ error: 'Directory super-admin access required' }, { status: 403 });
      const accessId = String(body.accessId || '').trim();
      if (!accessId) return Response.json({ error: 'accessId required' }, { status: 400 });
      const matches = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ id: accessId });
      const access = matches[0];
      if (!access) return Response.json({ error: 'Access record not found' }, { status: 404 });
      await base44.asServiceRole.entities.DirectoryListingAccess.update(access.id, {
        status: 'revoked',
        revoked_by_user_id: user.id,
        revoked_at: new Date().toISOString(),
      });
      return Response.json({ success: true, status: 'revoked' });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    const retry=directoryRetryAfter(error);
    if(retry){
      console.warn('directoryClaim entity reads throttled; retry in seconds:',retry);
      return directoryBusyResponse(retry);
    }
    console.error('directoryClaim error', error);
    return Response.json({ error: 'Directory request failed. Please refresh or contact support.', code:'DIRECTORY_ERROR' }, { status: 500 });
  }
});