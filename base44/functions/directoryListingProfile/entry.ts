import { createClientFromRequest } from 'npm:@base44/sdk@0.8.29';
import { authorisedDirectorySuperAdmin } from '../../shared/directorySuperAdmin.ts';
import { geocodeDirectoryVenues } from './geocode.ts';
import { publicDirectoryFallbackSnapshot } from './publicFallbackSnapshot.ts';
import { protectedDirectoryList, protectedDirectoryState } from './protectedContract.ts';
import { publicDirectorySlugAllowed, publicDirectoryListingAllowed } from '../../shared/directoryPublicationPolicy.mjs';
import { rallyHubEmailShellUsingTemplate } from '../../shared/rallyHubPlatformEmail.ts';
import { sendWithConfiguredEmailTransport } from './emailRouter.ts';

const clean = (value:any, max=500) => String(value ?? '').trim().slice(0, max);
const isRateLimit = (error:any) => /rate limit|too many requests|\b429\b|temporar(?:y|ily) busy/i.test(String(error?.message || error || ''));
const nullable = (value:any, max=500) => { const v = clean(value, max); return v || null; };
const safeUrl = (value:any) => {
  const v = clean(value, 500);
  if (!v) return null;
  try {
    const url = new URL(v);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    const marker = '/files/mp/public/';
    if (url.hostname === 'base44.app' && url.pathname.includes(marker)) {
      const tail = url.pathname.split(marker)[1];
      if (tail) return `https://media.base44.com/images/public/${tail}`;
    }
    return url.toString();
  } catch { return null; }
};
const weekOrder = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const sortSessions = (sessions:any[]) => [...sessions].sort((a:any,b:any) =>
  weekOrder.indexOf(a.day) - weekOrder.indexOf(b.day) ||
  String(a.start || '').localeCompare(String(b.start || '')) ||
  String(a.level || '').localeCompare(String(b.level || ''))
);
const safeLogoUrl = (value:any) => {
  const v = clean(value, 500);
  if (!v) return null;
  // Curated seed listings may use app-hosted public assets such as
  // /limerick-city-pickleball.webp. Preserve those on editor save while
  // rejecting protocol-relative/external-looking paths.
  if (/^\/(?!\/)[a-zA-Z0-9_./-]+\.(?:png|jpe?g|webp|gif|svg)$/i.test(v)) return v;
  return safeUrl(v);
};
const safeEmail = (value:any) => {
  const v = clean(value, 240).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null;
};
const safeNumber = (value:any, min:number, max:number) => {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
};
const idSafe = (value:any, fallback:string) => clean(value, 120).replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || fallback;
const phoneHref = (value:any) => {
  const raw = clean(value, 80);
  if (!raw) return null;
  let digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `353${digits.slice(1)}`;
  return `tel:+${digits}`;
};

const CONTACT_FEATURE_KEY = 'protected-contact-actions-v1';
const CONTACT_DEFAULT_DIRECTORY_KEY = 'protected-contact-default-directory';
const CONTACT_CONFIG_TTL_MS = 60 * 1000;
const CONTACT_CONFIG_STALE_MS = 15 * 60 * 1000;
let contactConfigCache:any = null;

async function contactProtectionConfig(base44:any) {
  const now = Date.now();
  if (contactConfigCache && now - contactConfigCache.savedAt < CONTACT_CONFIG_TTL_MS) return contactConfigCache.value;
  try {
    const [settings, rollouts, claims] = await Promise.all([
      base44.asServiceRole.entities.DirectorySettings.filter({}, '-updated_date', 100),
      base44.asServiceRole.entities.DirectoryContactRollout.filter({}, '-updated_at', 500),
      base44.asServiceRole.entities.DirectoryClaim.filter({}, '-reviewed_at', 500),
    ]);
    const globalEnabled = !!settings?.find((row:any) => row.key === CONTACT_FEATURE_KEY && row.active === true);
    const defaultDirectoryEnabled = !!settings?.find((row:any) => row.key === CONTACT_DEFAULT_DIRECTORY_KEY && row.active === true);
    if (!globalEnabled) {
      const value = { globalEnabled:false, defaultDirectoryEnabled:false, protectedSlugs:new Set<string>(), legacyHoldSlugs:new Set<string>(), hideNameSlugs:new Set<string>(), failClosed:false };
      contactConfigCache = { savedAt:now, value };
      return value;
    }
    const protectedSlugs = new Set<string>();
    const legacyHoldSlugs = new Set<string>();
    for (const row of rollouts || []) {
      if (!row?.listing_slug) continue;
      const mode = String(row?.mode || 'legacy');
      if (['protected_pilot','protected'].includes(mode)) protectedSlugs.add(String(row.listing_slug));
      if (mode === 'legacy') legacyHoldSlugs.add(String(row.listing_slug));
    }
    const hideNameSlugs = new Set<string>();
    const seenClaimSlugs = new Set<string>();
    for (const claim of claims || []) {
      const slug = String(claim?.listing_slug || '');
      if (!slug || seenClaimSlugs.has(slug)) continue;
      if (!['approved','auto_verified'].includes(String(claim?.status || ''))) continue;
      seenClaimSlugs.add(slug);
      if (claim?.public_name_opt_out === true) hideNameSlugs.add(slug);
    }
    const value = { globalEnabled:true, defaultDirectoryEnabled, protectedSlugs, legacyHoldSlugs, hideNameSlugs, failClosed:false };
    contactConfigCache = { savedAt:now, value };
    return value;
  } catch (error) {
    if (contactConfigCache && now - contactConfigCache.savedAt < CONTACT_CONFIG_STALE_MS) return contactConfigCache.value;
    return { globalEnabled:true, defaultDirectoryEnabled:true, protectedSlugs:new Set<string>(), legacyHoldSlugs:new Set<string>(), hideNameSlugs:new Set<string>(), failClosed:true };
  }
}

async function protectedStateWithPrivacy(base44:any, listingSlug:string, state:any) {
  const config = await contactProtectionConfig(base44);
  return protectedDirectoryState(state, { hideContactName:config.failClosed || config.hideNameSlugs.has(listingSlug) });
}

async function publicStateForRollout(base44:any, listingSlug:string, state:any) {
  if (['coach','equipment'].includes(String(state?.base?.listingType || state?.profile?.listingType))) return protectedDirectoryState(state, { hideContactName:true });
  const config = await contactProtectionConfig(base44);
  const protectedForListing = config.failClosed || config.protectedSlugs.has(listingSlug) || (config.defaultDirectoryEnabled && !config.legacyHoldSlugs.has(listingSlug));
  return protectedForListing
    ? protectedDirectoryState(state, { hideContactName:config.failClosed || config.hideNameSlugs.has(listingSlug) })
    : state;
}

async function protectedListWithPrivacy(base44:any, listings:any) {
  const config = await contactProtectionConfig(base44);
  const optionsBySlug:any = {};
  for (const slug of Object.keys(listings || {})) if (config.failClosed || config.hideNameSlugs.has(slug)) optionsBySlug[slug] = { hideContactName:true };
  return protectedDirectoryList(listings, optionsBySlug);
}

async function publicListForRollout(base44:any, listings:any) {
  const config = await contactProtectionConfig(base44);
  const coachSafe:any = { ...(listings || {}) };
  for (const [slug, state] of Object.entries(coachSafe) as any) {
    if (['coach','equipment'].includes(String(state?.base?.listingType || state?.profile?.listingType))) coachSafe[slug] = protectedDirectoryState(state, { hideContactName:true });
  }
  listings = coachSafe;
  if (!config.globalEnabled) return listings;
  if (!config.defaultDirectoryEnabled && !config.protectedSlugs.size) return listings;
  const out:any = { ...(listings || {}) };
  if (config.failClosed || config.defaultDirectoryEnabled) {
    for (const slug of Object.keys(out)) {
      if (!config.failClosed && config.legacyHoldSlugs.has(slug)) continue;
      out[slug] = protectedDirectoryState(out[slug], { hideContactName:config.failClosed || config.hideNameSlugs.has(slug) });
    }
    return out;
  }
  for (const slug of config.protectedSlugs) {
    if (out[slug]) out[slug] = protectedDirectoryState(out[slug], { hideContactName:config.hideNameSlugs.has(slug) });
  }
  return out;
}

// Public Directory reads are identical for every visitor. Keep one warm snapshot per
// function isolate and collapse simultaneous cold requests onto the same rebuild.
// This prevents a launch-day burst from multiplying into three Base44 entity reads
// per visitor. Writes invalidate the snapshot immediately.
const PUBLIC_LIST_CACHE_TTL_MS = 60 * 1000;
const PUBLIC_LIST_STALE_IF_BUSY_MS = 15 * 60 * 1000;
const PUBLIC_GET_CACHE_TTL_MS = 60 * 1000;
const PUBLIC_GET_STALE_IF_BUSY_MS = 15 * 60 * 1000;
let publicListCache:any = null;
let publicListInFlight:Promise<any> | null = null;
const publicGetCache = new Map<string, any>();
const publicGetInFlight = new Map<string, Promise<any>>();

function invalidatePublicListCache() {
  publicListCache = null;
}

function invalidatePublicGetCache(listingSlug:string) {
  publicGetCache.delete(listingSlug);
}

async function buildPublicClub(base44:any, listingSlug:string) {
  const [rows, dynamicRows, waitingListConfigs] = await Promise.all([
    base44.asServiceRole.entities.DirectoryListingProfile.filter({ listing_slug: listingSlug, status: 'active' }, '-updated_at', 5),
    base44.asServiceRole.entities.DirectoryListingRecord.filter({ slug: listingSlug, status: 'active' }, '-published_at', 5),
    base44.asServiceRole.entities.ClubWaitingListConfig.filter({ public_slug:listingSlug, status:'active' }, '-updated_date', 5),
  ]);
  const row = rows?.[0] || null;
  const dynamic = dynamicRows?.[0] || null;
  if (!publicDirectorySlugAllowed(listingSlug) || dynamic && !publicDirectoryListingAllowed({slug:listingSlug,visibility:dynamic.visibility,status:dynamic.status})) {
    return { success:true, listingSlug, verificationStatus:'unclaimed', profile:null, base:null };
  }
  const profile = parseJson(row?.public_json);
  const base = parseJson(dynamic?.base_json);
  const waitingListUrl = safeUrl(waitingListConfigs?.[0]?.public_entry_url);
  if (waitingListUrl) {
    if (profile) profile.waitingListUrl = waitingListUrl;
    if (base) base.waitingListUrl = waitingListUrl;
  }
  const verificationStatus = await verifiedStatus(base44, listingSlug);
  return { success:true, listingSlug, verificationStatus, profile, base };
}

async function getPublicClub(base44:any, listingSlug:string) {
  const now = Date.now();
  const cached = publicGetCache.get(listingSlug);
  if (cached && now - cached.savedAt < PUBLIC_GET_CACHE_TTL_MS) return cached.data;
  if (publicGetInFlight.has(listingSlug)) return publicGetInFlight.get(listingSlug);

  const request = buildPublicClub(base44, listingSlug)
    .then((data:any) => {
      publicGetCache.set(listingSlug, { savedAt: Date.now(), data });
      return data;
    })
    .catch((error:any) => {
      const stale = publicGetCache.get(listingSlug);
      if (stale && Date.now() - stale.savedAt < PUBLIC_GET_STALE_IF_BUSY_MS && isRateLimit(error)) return stale.data;
      if (isRateLimit(error)) {
        const fallback:any = publicDirectoryFallbackSnapshot[listingSlug] || {};
        const data = {
          success: true,
          listingSlug,
          verificationStatus: fallback.verificationStatus || 'unclaimed',
          profile: fallback.profile || null,
          base: fallback.base || null,
          degraded: true,
        };
        publicGetCache.set(listingSlug, { savedAt: Date.now(), data });
        return data;
      }
      throw error;
    })
    .finally(() => { publicGetInFlight.delete(listingSlug); });

  publicGetInFlight.set(listingSlug, request);
  return request;
}

async function buildPublicDirectoryList(base44:any) {
  const [rows, accesses, dynamicRows, waitingListConfigs] = await Promise.all([
    base44.asServiceRole.entities.DirectoryListingProfile.filter({ status: 'active' }, '-updated_at', 500),
    base44.asServiceRole.entities.DirectoryListingAccess.filter({ status: 'active' }, '-granted_at', 500),
    base44.asServiceRole.entities.DirectoryListingRecord.filter({ status: 'active' }, '-published_at', 500),
    base44.asServiceRole.entities.ClubWaitingListConfig.filter({ status:'active' }, '-updated_date', 500),
  ]);
  const hidden = new Set((dynamicRows || []).filter((x:any) => !publicDirectoryListingAllowed(x)).map((x:any) => x.slug));
  const verified = new Set((accesses || []).filter((x:any) => !hidden.has(x.listing_slug)).map((x:any) => x.listing_slug));
  const result:any = {};
  for (const row of dynamicRows || []) {
    if (!publicDirectoryListingAllowed(row) || result[row.slug]) continue;
    result[row.slug] = { base: parseJson(row.base_json), profile: null, verificationStatus: verified.has(row.slug) ? 'verified' : 'unclaimed' };
  }
  for (const row of rows || []) {
    if (!publicDirectorySlugAllowed(row.listing_slug) || hidden.has(row.listing_slug)) continue;
    const current = result[row.listing_slug] || { base: null, profile: null, verificationStatus: verified.has(row.listing_slug) ? 'verified' : 'unclaimed' };
    if (!current.profile) current.profile = parseJson(row.public_json);
    current.verificationStatus = verified.has(row.listing_slug) ? 'verified' : 'unclaimed';
    result[row.listing_slug] = current;
  }
  for (const slug of verified) {
    if (!result[slug]) result[slug] = { base: null, profile: null, verificationStatus: 'verified' };
  }
  for (const config of waitingListConfigs || []) {
    const slug = clean(config?.public_slug, 180);
    const url = safeUrl(config?.public_entry_url);
    const current = slug ? result[slug] : null;
    if (!current || !url) continue;
    if (current.profile) current.profile.waitingListUrl = url;
    if (current.base) current.base.waitingListUrl = url;
  }
  return result;
}

async function getPublicDirectoryList(base44:any) {
  const now = Date.now();
  if (publicListCache && now - publicListCache.savedAt < PUBLIC_LIST_CACHE_TTL_MS) return publicListCache.listings;
  if (publicListInFlight) return publicListInFlight;

  const stale = publicListCache;
  publicListInFlight = buildPublicDirectoryList(base44)
    .then((listings:any) => {
      publicListCache = { savedAt: Date.now(), listings };
      return listings;
    })
    .catch((error:any) => {
      if (stale && Date.now() - stale.savedAt < PUBLIC_LIST_STALE_IF_BUSY_MS && isRateLimit(error)) {
        return stale.listings;
      }
      if (isRateLimit(error)) {
        // Last-resort launch resilience: return the last known-good public snapshot
        // rather than failing a first-time visitor with a 503 during a traffic burst.
        publicListCache = { savedAt: Date.now(), listings: publicDirectoryFallbackSnapshot, degraded: true };
        return publicDirectoryFallbackSnapshot;
      }
      throw error;
    })
    .finally(() => { publicListInFlight = null; });

  return publicListInFlight;
}

function parseJson(value:any) {
  if (!value) return null;
  try { return JSON.parse(value); } catch { return null; }
}

function sanitiseProfile(input:any) {
  const venuesIn = Array.isArray(input?.venues) ? input.venues.slice(0, 20) : [];
  const venues = venuesIn.map((v:any, i:number) => ({
    id: idSafe(v?.id, `venue-${i+1}`),
    name: clean(v?.name, 220),
    shortName: nullable(v?.shortName, 120),
    address: nullable(v?.address, 320),
    eircode: nullable(v?.eircode, 40),
    indoor: typeof v?.indoor === 'boolean' ? v.indoor : null,
    courts: safeNumber(v?.courts, 1, 100),
    latitude: safeNumber(v?.latitude, -90, 90),
    longitude: safeNumber(v?.longitude, -180, 180),
    mapUrl: safeUrl(v?.mapUrl),
    websiteUrl: safeUrl(v?.websiteUrl),
    playType: nullable(v?.playType, 120),
    source: clean(v?.source, 40) === 'Spond' ? 'Spond' : null,
  })).filter((v:any) => v.name);

  const venueIds = new Set(venues.map((v:any) => v.id));
  const sessionsIn = Array.isArray(input?.sessions) ? input.sessions.slice(0, 80) : [];
  const sessions = sortSessions(sessionsIn.map((s:any, i:number) => ({
    id: idSafe(s?.id, `session-${i+1}`),
    venueId: venueIds.has(clean(s?.venueId, 120)) ? clean(s?.venueId, 120) : (venues[0]?.id || null),
    day: ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].includes(clean(s?.day, 20)) ? clean(s?.day, 20) : 'Monday',
    start: nullable(s?.start, 10),
    end: nullable(s?.end, 10),
    meetTime: nullable(s?.meetTime, 10),
    level: clean(s?.level, 180) || 'Club Session',
    price: safeNumber(s?.price, 0, 10000),
    paymentMethod: ['Cash','Online','Pay at venue','Included in membership','Contact club'].includes(clean(s?.paymentMethod, 80)) ? clean(s?.paymentMethod, 80) : null,
    capacity: safeNumber(s?.capacity, 1, 10000),
    host: nullable(s?.host, 180),
    showPublicJoinLink: s?.showPublicJoinLink === true,
    publicJoinUrl: safeUrl(s?.publicJoinUrl),
    source: clean(s?.source, 40) === 'Spond' ? 'Spond' : null,
  })).filter((s:any) => s.venueId && s.start));

  return {
    listingType: nullable(input?.listingType, 60),
    photoUrl: safeUrl(input?.photoUrl),
    photoSourceUrl: safeUrl(input?.photoSourceUrl),
    photoCrop: input?.photoCrop && typeof input.photoCrop === 'object' ? {
      zoom: safeNumber(input.photoCrop.zoom,0.7,2) ?? 1,
      offsetX: safeNumber(input.photoCrop.offsetX,-100,100) ?? 0,
      offsetY: safeNumber(input.photoCrop.offsetY,-100,100) ?? 0,
    } : null,
    town: nullable(input?.town, 160),
    county: nullable(input?.county, 160),
    serviceArea: nullable(input?.serviceArea, 240),
    qualifications: (Array.isArray(input?.qualifications) ? input.qualifications : []).slice(0,30).map((v:any)=>clean(v,300)).filter(Boolean),
    coachingExperience: nullable(input?.coachingExperience, 1600),
    coachingServices: (Array.isArray(input?.coachingServices) ? input.coachingServices : []).slice(0,30).map((v:any)=>clean(v,300)).filter(Boolean),
    areasServed: (Array.isArray(input?.areasServed) ? input.areasServed : []).slice(0,32).map((v:any)=>clean(v,160)).filter(Boolean),
    linkedin: safeUrl(input?.linkedin),
    name: nullable(input?.name, 220),
    description: nullable(input?.description, 1600),
    membershipStatus: nullable(input?.membershipStatus, 240),
    guestPolicy: nullable(input?.guestPolicy, 1800),
    policyLabel: nullable(input?.policyLabel, 120),
    website: safeUrl(input?.website),
    facebook: safeUrl(input?.facebook),
    instagram: safeUrl(input?.instagram),
    tiktok: safeUrl(input?.tiktok),
    shopUrl: safeUrl(input?.shopUrl),
    productCategories: (Array.isArray(input?.productCategories) ? input.productCategories : []).slice(0,40).map((v:any)=>clean(v,120)).filter(Boolean),
    waitingListUrl: safeUrl(input?.waitingListUrl),
    joiningCtaLabel: nullable(input?.joiningCtaLabel, 120),
    logoUrl: safeLogoUrl(input?.logoUrl),
    contact: {
      name: nullable(input?.contact?.name, 180),
      phone: nullable(input?.contact?.phone, 80),
      phoneHref: phoneHref(input?.contact?.phone),
      email: safeEmail(input?.contact?.email),
      whatsapp: safeUrl(input?.contact?.whatsapp),
    },
    venues,
    sessions,
  };
}

async function verifiedStatus(base44:any, slug:string) {
  const access = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug: slug, status: 'active' });
  return access?.length ? 'verified' : 'unclaimed';
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || 'public_get');

    if (action === 'public_get' || action === 'protected_public_get') {
      const listingSlug = clean(body.listingSlug, 180);
      if (!listingSlug) return Response.json({ error: 'listingSlug required' }, { status: 400 });
      if (!publicDirectorySlugAllowed(listingSlug)) return Response.json({error:'Listing not found'},{status:404,headers:{'Cache-Control':'no-store'}});
      const data = await getPublicClub(base44, listingSlug);
      const payload = action === 'protected_public_get'
        ? { ...(await protectedStateWithPrivacy(base44, listingSlug, data)), contractVersion:'protected-v1' }
        : await publicStateForRollout(base44, listingSlug, data);
      return Response.json(
        payload,
        { headers: { 'Cache-Control': 'public, max-age=5, stale-while-revalidate=30' } }
      );
    }

    if (action === 'public_list' || action === 'protected_public_list') {
      const raw = await getPublicDirectoryList(base44);
      const result = Object.fromEntries(Object.entries(raw || {}).filter(([slug,state]:[string,any])=>publicDirectorySlugAllowed(slug)&&publicDirectoryListingAllowed({...state?.base,slug})));
      const listings = action === 'protected_public_list'
        ? await protectedListWithPrivacy(base44, result)
        : await publicListForRollout(base44, result);
      return Response.json(
        { success: true, listings, ...(action === 'protected_public_list' ? { contractVersion:'protected-v1' } : {}) },
        { headers: { 'Cache-Control': 'public, max-age=5, stale-while-revalidate=30' } }
      );
    }

    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Sign in required' }, { status: 401 });

    if (action === 'private_get') {
      const listingSlug = clean(body.listingSlug, 180);
      if (!listingSlug) return Response.json({ error:'listingSlug required' }, { status:400 });
      let allowed = authorisedDirectorySuperAdmin(user);
      if (!allowed) {
        const access = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug:listingSlug, user_id:user.id, status:'active' });
        allowed = !!access?.length;
      }
      if (!allowed) return Response.json({ error:'Directory editor access required' }, { status:403 });
      const rows = await base44.asServiceRole.entities.DirectoryListingProfile.filter({ listing_slug: listingSlug, status:'active' }, '-updated_at', 5);
      const dynamicRows = await base44.asServiceRole.entities.DirectoryListingRecord.filter({ slug:listingSlug, status:'active' }, '-published_at', 5);
      const row = rows?.[0] || null;
      const dynamic = dynamicRows?.[0] || null;
      const profile = parseJson(row?.public_json);
      const base = parseJson(dynamic?.base_json);
      const setup = parseJson(dynamic?.setup_json) || {};
      // Older completed journeys logged completion but did not persist checklist state.
      // Restore completion for this authorised editor without sending another email.
      if (!setup?.review?.completedAt) {
        const priorCompletion = await base44.asServiceRole.entities.AuditLog.filter({
          action:'directory_guided_completion_email_reserved',
          scope_id:`${listingSlug}:${user.id}`
        },'-created_date',1);
        if (priorCompletion?.[0]) setup.review = {completedAt:priorCompletion[0].created_date,completedByUserId:user.id};
      }
      // The coach's forwarding/contact endpoint is private. Return it only to an authorised
      // signed-in editor; public_get must never expose the email or mobile.
      let privateContact = null;
      if (['coach','equipment'].includes(String(dynamic?.listing_type || base?.listingType || profile?.listingType))) {
        const endpoints = await base44.asServiceRole.entities.DirectoryContactEndpoint.filter({listing_slug:listingSlug,status:'active'},'-updated_at',10);
        const entry = (endpoints || []).find((item:any)=>item.email || item.phone || item.contact_name);
        if (entry) privateContact = {name:clean(entry.contact_name,180),email:safeEmail(entry.email),phone:clean(entry.phone,80)};
        else {
          // Trusted contact details were collected when the coach preview was created.
          // Only return them to the authorised owner/editor; never expose via public_get.
          const trusted = parseJson(dynamic?.trusted_contacts_json);
          const supplied = (Array.isArray(trusted) ? trusted : []).find((item:any) => item?.name || item?.email || item?.phone);
          if (supplied) privateContact = {name:clean(supplied.name,180),email:safeEmail(supplied.email),phone:clean(supplied.phone,80)};
        }
      }
      return Response.json({ success:true, listingSlug, visibility:dynamic?.visibility || 'public', verificationStatus:await verifiedStatus(base44, listingSlug), profile, base, setup, privateContact });
    }

    if (action === 'confirm_identity') {
      const listingSlug = clean(body.listingSlug, 180);
      const publicName = clean(body.publicName, 220);
      if (!listingSlug || !publicName) return Response.json({ error:'listingSlug and publicName required' }, { status:400 });
      let allowed = authorisedDirectorySuperAdmin(user);
      if (!allowed) {
        const access = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug:listingSlug, user_id:user.id, status:'active' });
        allowed = !!access?.length;
      }
      if (!allowed) return Response.json({ error:'Verified directory editor access required' }, { status:403 });

      const dynamicRows = await base44.asServiceRole.entities.DirectoryListingRecord.filter({ slug:listingSlug, status:'active' }, '-published_at', 5);
      const dynamic = dynamicRows?.[0];
      if (!dynamic) return Response.json({ error:'Database-backed Directory listing required for identity confirmation' }, { status:404 });
      const setup = parseJson(dynamic.setup_json, {});
      const identity = setup?.identity || {};
      const candidates = Array.isArray(identity?.candidates) ? identity.candidates.map((item:any)=>clean(typeof item === 'string' ? item : item?.name, 220)).filter(Boolean) : [];
      const allowCustom = identity?.allowCustom !== false;
      if (identity?.requiresConfirmation === true && !allowCustom && candidates.length && !candidates.includes(publicName)) {
        return Response.json({ error:'Choose one of the recognised public names.' }, { status:400 });
      }

      const now = new Date().toISOString();
      const nextIdentity = { ...identity, requiresConfirmation:false, confirmed:true, selectedPublicName:publicName, confirmedAt:now, confirmedByUserId:user.id };
      const nextSetup = { ...setup, identity:nextIdentity };
      const base = parseJson(dynamic.base_json, {}) || {};
      await base44.asServiceRole.entities.DirectoryListingRecord.update(dynamic.id, {
        name:publicName,
        base_json:JSON.stringify({ ...base, name:publicName }),
        setup_json:JSON.stringify(nextSetup),
      });

      const profiles = await base44.asServiceRole.entities.DirectoryListingProfile.filter({ listing_slug:listingSlug, status:'active' }, '-updated_at', 5);
      if (profiles?.[0]) {
        const publicProfile = parseJson(profiles[0].public_json, {}) || {};
        await base44.asServiceRole.entities.DirectoryListingProfile.update(profiles[0].id, {
          public_json:JSON.stringify({ ...publicProfile, name:publicName }),
          updated_by_user_id:user.id,
          updated_at:now,
        });
      }

      const accesses = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug:listingSlug, status:'active' }, '-granted_at', 100);
      for (const access of accesses || []) {
        if (access.listing_name_snapshot !== publicName) await base44.asServiceRole.entities.DirectoryListingAccess.update(access.id, { listing_name_snapshot:publicName });
      }
      const endpoints = await base44.asServiceRole.entities.DirectoryContactEndpoint.filter({ listing_slug:listingSlug, status:'active' }, '-updated_at', 20).catch(()=>[]);
      for (const endpoint of endpoints || []) {
        if (endpoint.listing_name_snapshot !== publicName) await base44.asServiceRole.entities.DirectoryContactEndpoint.update(endpoint.id, { listing_name_snapshot:publicName, updated_by_user_id:user.id, updated_at:now });
      }

      // Directory identity confirmation updates Directory-owned records only.
      // Tenant/Club identity changes require a separate explicit, audited action.

      invalidatePublicListCache();
      invalidatePublicGetCache(listingSlug);
      return Response.json({ success:true, listingSlug, publicName, setup:nextSetup });
    }

    if (action === 'complete_guided_setup') {
      // Only explicit Finish review can trigger completion; ordinary saves and autosaves cannot.
      const listingSlug = clean(body.listingSlug, 180);
      if (!listingSlug) return Response.json({ error:'Listing required' }, { status:400 });
      const access = await base44.asServiceRole.entities.DirectoryListingAccess.filter({listing_slug:listingSlug,user_id:user.id,status:'active'});
      if (!access?.length && !authorisedDirectorySuperAdmin(user)) return Response.json({error:'Verified Directory access required'}, {status:403});
      const listingRows = await base44.asServiceRole.entities.DirectoryListingRecord.filter({slug:listingSlug,status:'active'},'-published_at',5);
      const listing = listingRows?.[0];
      if (!listing) return Response.json({error:'Directory listing not found'},{status:404});
      const categoryMap:Record<string,string> = {coach:'coaching',coaching:'coaching',equipment:'suppliers',supplier:'suppliers',suppliers:'suppliers',club:'clubs',holiday:'holidays',holidays:'holidays',events:'events',event:'events',organiser:'events'};
      const category = categoryMap[String(listing.listing_type || '').toLowerCase()];
      if (!category) return Response.json({success:true,emailStatus:'not_configured_for_category'});
      const profileRows = await base44.asServiceRole.entities.DirectoryListingProfile.filter({listing_slug:listingSlug,status:'active'},'-updated_at',2);
      const profile = parseJson(profileRows?.[0]?.public_json) || {};
      if (!clean(profile.name,220) || !clean(profile.description,2000)) return Response.json({error:'Save your name and profile description before completing the guided review.'},{status:400});
      const now=new Date().toISOString();
      const setup=parseJson(listing.setup_json) || {};
      if (!setup?.review?.completedAt) {
        setup.review={completedAt:now,completedByUserId:user.id};
        await base44.asServiceRole.entities.DirectoryListingRecord.update(listing.id,{setup_json:JSON.stringify(setup)});
      }
      const purpose = `directory_${category}_profile_completed`;
      const templates = await base44.asServiceRole.entities.CommunicationTemplate.filter({owner_scope:'platform',purpose,status:'approved'},'-updated_date',5);
      const template = templates?.[0];
      if (!template) return Response.json({success:true,emailStatus:'awaiting_template_approval'});
      const recipient = String(user.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) return Response.json({error:'Your RallyHub login needs a verified email address'},{status:400});
      const key = `${listingSlug}:${user.id}`;
      const prior = await base44.asServiceRole.entities.AuditLog.filter({action:'directory_guided_completion_email_reserved',scope_id:key},'-created_date',10);
      if (prior?.length) return Response.json({success:true,emailStatus:'already_processed'});
      const manageUrl = `https://rallyhub.ie/directory/${encodeURIComponent(listingSlug)}/edit?guided=1`;
      const firstName = clean(user.full_name || user.display_name || '',180).split(/\s+/)[0] || 'there';
      const values:Record<string,string> = {CONTACT_NAME:firstName,LISTING_NAME:clean(profile.name,220),MANAGE_LINK:manageUrl};
      const render=(str:string)=>String(str||'').replace(/{{\s*(CONTACT_NAME|LISTING_NAME|MANAGE_LINK)\s*}}/g,(_,k)=>values[k]);
      const subject=render(template.subject_template);
      // The approved branded email shell provides its own signature.
      // Normalise greeting to first name and remove duplicate sign-offs in body.
      const textBody=render(template.plain_text_template)
        .replace(/^Hi\s+[^,\n]+,/i,`Hi ${firstName},`)
        .replace(/\n\s*Yours in sport,?\s*$/i,'').trim();
      if (!subject || !textBody || /{{\s*[A-Z_]+\s*}}/.test(subject+' '+textBody)) return Response.json({error:'Approved completion template has unresolved placeholders'},{status:409});
      // Reserve before external send. Never retry automatically after an uncertain provider response.
      await base44.asServiceRole.entities.AuditLog.create({tenant_id:'platform',user_id:user.id,action:'directory_guided_completion_email_reserved',entity_type:'DirectoryListing',entity_id:listingSlug,scope_type:'DirectoryListing',scope_id:key,after_state:JSON.stringify({recipient,purpose}),reason:'One-time guided profile completion email send reservation.'});
      try {
        const safeText=textBody.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>');
        const htmlBody=await rallyHubEmailShellUsingTemplate(base44,purpose,{title:'Thank you for completing your Directory profile',preheader:`${values.LISTING_NAME} is ready to maintain.`,content:`<p>${safeText}</p>`,actionUrl:manageUrl,actionLabel:'Manage your Directory profile',footerNote:'RallyHub Directory'});
        await sendWithConfiguredEmailTransport(base44,{scopeType:'platform',purpose:'directory'},{to:recipient,subject,textBody,htmlBody});
        await base44.asServiceRole.entities.AuditLog.create({tenant_id:'platform',user_id:user.id,action:'directory_guided_completion_email_sent',entity_type:'DirectoryListing',entity_id:listingSlug,scope_type:'DirectoryListing',scope_id:key,after_state:JSON.stringify({recipient,purpose}),reason:'Approved guided profile completion message sent.'}).catch(()=>{});
        return Response.json({success:true,emailStatus:'sent',recipient});
      } catch (sendError) {
        console.error('Directory guided completion email delivery failed',sendError);
        return Response.json({success:true,emailStatus:'delivery_failed_review_required'});
      }
    }

    if (action === 'save_coach_private_contact' || action === 'save_supplier_private_contact') {
      const listingSlug=clean(body.listingSlug,180);
      if(!listingSlug || body.confirmEmail!==true || body.confirmMobile!==true) return Response.json({error:'Confirm the coaching email and mobile separately'},{status:400});
      let authorised=authorisedDirectorySuperAdmin(user);
      if(!authorised){
        const rights=await base44.asServiceRole.entities.DirectoryListingAccess.filter({listing_slug:listingSlug,user_id:user.id,status:'active'});
        authorised=!!rights?.length;
      }
      if(!authorised)return Response.json({error:'Directory editor access required'},{status:403});
      const records=await base44.asServiceRole.entities.DirectoryListingRecord.filter({slug:listingSlug,status:'active'},'-published_at',5);
      const expectedType=action==='save_supplier_private_contact'?'equipment':'coach';
      if(records?.[0]?.listing_type!==expectedType)return Response.json({error:'Protected contact requires the matching listing type'},{status:400});
      const name=clean(body.contact?.name,160);
      const email=safeEmail(body.contact?.email);
      const phone=clean(body.contact?.phone,80);
      if(!name||!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!phone)return Response.json({error:'Contact name, valid email and mobile are required'},{status:400});
      const existing=await base44.asServiceRole.entities.DirectoryContactEndpoint.filter({listing_slug:listingSlug,status:'active'},'-updated_at',10);
      const target=existing?.[0];
      const now=new Date().toISOString();
      const values={listing_slug:listingSlug,listing_name_snapshot:clean(records[0].name,220),contact_name:name,email,phone,
        whatsapp_url:'',allow_call:false,allow_whatsapp:false,allow_email:true,status:'active',updated_by_user_id:user.id,updated_at:now};
      if(target)await base44.asServiceRole.entities.DirectoryContactEndpoint.update(target.id,values);
      else await base44.asServiceRole.entities.DirectoryContactEndpoint.create(values);
      return Response.json({success:true,privateContact:{name,email,phone},message:'Protected contact details saved. Email and mobile are not published.'});
    }

    if (action === 'save') {
      const listingSlug = clean(body.listingSlug, 180);
      if (!listingSlug) return Response.json({ error: 'listingSlug required' }, { status: 400 });
      let allowed = authorisedDirectorySuperAdmin(user);
      if (!allowed) {
        const access = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug: listingSlug, user_id: user.id, status: 'active' });
        allowed = !!access?.length;
      }
      if (!allowed) return Response.json({ error: 'Verified directory editor access required' }, { status: 403 });

      const listingRecords = await base44.asServiceRole.entities.DirectoryListingRecord.filter({ slug:listingSlug, status:'active' }, '-published_at', 5);
      const protectedListing = ['coach','equipment'].includes(String(listingRecords?.[0]?.listing_type));
      const publicProfile = sanitiseProfile(body.profile || {});
      if (protectedListing) { publicProfile.listingType = listingRecords[0].listing_type; publicProfile.contact = { name:null, phone:null, phoneHref:null, email:null, whatsapp:null }; }

      publicProfile.venues = await geocodeDirectoryVenues(publicProfile.venues || [], { town: clean(body.town, 120), county: clean(body.county, 120) });
      const publicJson = JSON.stringify(publicProfile);
      const now = new Date().toISOString();
      const existing = await base44.asServiceRole.entities.DirectoryListingProfile.filter({ listing_slug: listingSlug, status: 'active' }, '-updated_at', 5);
      const beforeJson = existing?.[0]?.public_json || null;
      let record;
      if (existing?.[0]) {
        record = await base44.asServiceRole.entities.DirectoryListingProfile.update(existing[0].id, {
          public_json: publicJson, updated_by_user_id: user.id, updated_at: now,
        });
      } else {
        record = await base44.asServiceRole.entities.DirectoryListingProfile.create({
          listing_slug: listingSlug, public_json: publicJson, status: 'active', updated_by_user_id: user.id, updated_at: now,
        });
      }

      if (!protectedListing) {
      // Keep the protected-contact override aligned with owner/editor changes.
      // Claim privacy preferences remain authoritative over raw contact fields.
      try {
        const claims = await base44.asServiceRole.entities.DirectoryClaim.filter({ listing_slug:listingSlug }, '-reviewed_at', 20);
        const claim = (claims || []).find((row:any) => ['approved','auto_verified'].includes(String(row?.status || ''))) || null;
        const phoneOptOut = claim?.public_phone_opt_out === true;
        const nameOptOut = claim?.public_name_opt_out === true;
        const contact = publicProfile?.contact || {};
        const endpointPatch = {
          listing_slug:listingSlug,
          listing_name_snapshot:clean(publicProfile?.name || listingSlug, 240),
          contact_name:nameOptOut ? '' : clean(contact?.name, 160),
          contact_role:clean(claim?.claimant_role, 120),
          phone:phoneOptOut ? '' : clean(contact?.phone, 100),
          email:safeEmail(contact?.email) || '',
          whatsapp_url:phoneOptOut ? '' : (safeUrl(contact?.whatsapp) || ''),
          allow_call:!phoneOptOut && !!clean(contact?.phone, 100),
          allow_whatsapp:!phoneOptOut && !!safeUrl(contact?.whatsapp),
          allow_email:!!safeEmail(contact?.email),
          status:'active',
          updated_by_user_id:user.id,
          updated_at:now,
        };
        const endpoints = await base44.asServiceRole.entities.DirectoryContactEndpoint.filter({ listing_slug:listingSlug, status:'active' }, '-updated_at', 5);
        if (endpoints?.[0]) await base44.asServiceRole.entities.DirectoryContactEndpoint.update(endpoints[0].id, endpointPatch);
        else await base44.asServiceRole.entities.DirectoryContactEndpoint.create(endpointPatch);
      } catch (contactEndpointSyncError) {
        console.warn('Protected contact endpoint sync failed', contactEndpointSyncError?.message || contactEndpointSyncError);
      }

      } // Coach public edits never overwrite private contact endpoints.

      // Keep the editable display name aligned with database-backed listings while
      // deliberately preserving the stable listing slug / URL.
      if (publicProfile?.name) {
        try {
          const dynamicRows = await base44.asServiceRole.entities.DirectoryListingRecord.filter({ slug: listingSlug, status: 'active' }, '-published_at', 5);
          const dynamic = dynamicRows?.[0];
          if (dynamic) {
            const base = parseJson(dynamic.base_json) || {};
            await base44.asServiceRole.entities.DirectoryListingRecord.update(dynamic.id, {
              name: publicProfile.name,
              base_json: JSON.stringify({ ...base, name: publicProfile.name }),
            });
          }
          const accesses = await base44.asServiceRole.entities.DirectoryListingAccess.filter({ listing_slug: listingSlug, status: 'active' }, '-granted_at', 100);
          for (const access of accesses || []) {
            if (access.listing_name_snapshot !== publicProfile.name) {
              await base44.asServiceRole.entities.DirectoryListingAccess.update(access.id, { listing_name_snapshot: publicProfile.name });
            }
          }
        } catch (nameSyncError) {
          console.warn('Directory display-name sync failed', nameSyncError?.message || nameSyncError);
        }
      }

      // For database-backed listings curated by a RallyHub Super Admin, keep the
      // trusted claim contact aligned with the contact shown in the editor. This is
      // what allows an invited representative to auto-verify with the same email.
      if (authorisedDirectorySuperAdmin(user) && publicProfile?.contact?.email) {
        try {
          const dynamicRows = await base44.asServiceRole.entities.DirectoryListingRecord.filter({ slug: listingSlug, status: 'active' }, '-published_at', 5);
          const dynamic = dynamicRows?.[0];
          if (dynamic) {
            const trusted = [{
              name: publicProfile.contact?.name || null,
              email: publicProfile.contact?.email || null,
              phone: publicProfile.contact?.phone || null,
            }];
            await base44.asServiceRole.entities.DirectoryListingRecord.update(dynamic.id, { trusted_contacts_json: JSON.stringify(trusted) });
          }
        } catch (contactSyncError) {
          console.warn('Directory trusted-contact sync failed', contactSyncError?.message || contactSyncError);
        }
      }
      try {
        await base44.asServiceRole.entities.DirectoryListingAudit.create({
          listing_slug: listingSlug,
          user_id: user.id,
          action: beforeJson ? 'profile_updated' : 'profile_created',
          occurred_at: now,
          ...(beforeJson ? { before_json: beforeJson } : {}),
          after_json: publicJson,
        });
      } catch (auditError) {
        console.warn('Directory listing audit write failed', auditError?.message || auditError);
      }
      invalidatePublicListCache();
      invalidatePublicGetCache(listingSlug);
      return Response.json({ success: true, profile: publicProfile, updatedAt: now, id: record?.id || existing?.[0]?.id || null });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    console.error('directoryListingProfile error', error);
    if (isRateLimit(error)) {
      return Response.json(
        { error: 'RallyHub is temporarily busy. Please try again shortly.', retryAfterSeconds: 3 },
        { status: 503, headers: { 'Retry-After': '3' } }
      );
    }
    return Response.json({ error: 'Unable to process the directory profile request right now.' }, { status: 500 });
  }
});
