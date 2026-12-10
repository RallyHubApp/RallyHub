import { base44 } from '@/api/base44Client';

const CACHE_KEY = 'rallyhub.publicDirectory.v3';
const LEGACY_CONTACT_CACHE_KEY = 'rallyhub.publicDirectory.v2';
const FRESH_MS = 5 * 60 * 1000;

let memoryCache = null;
let inFlight = null;
const listingsInFlight = new Map();

function readStored() {
  if (memoryCache) return memoryCache;
  try {
    // Step 4 contact-protection pilot: discard the older cache because it may contain
    // legacy public phone/email values for Clare Pickleball.
    window.localStorage.removeItem(LEGACY_CONTACT_CACHE_KEY);
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.savedAt !== 'number' || typeof parsed.listings !== 'object') return null;
    memoryCache = parsed;
    return parsed;
  } catch {
    return null;
  }
}

function store(listings) {
  const payload = { savedAt: Date.now(), listings: listings || {} };
  memoryCache = payload;
  try { window.localStorage.setItem(CACHE_KEY, JSON.stringify(payload)); } catch {}
  return payload.listings;
}

export function invalidatePublicDirectoryCache() {
  memoryCache = null;
  inFlight = null;
  listingsInFlight.clear();
  try { window.localStorage.removeItem(CACHE_KEY); } catch {}
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const isBusyError = error => [429, 503].includes(Number(error?.response?.status)) || /temporarily busy|rate limit|too many requests|\b429\b/i.test(String(error?.response?.data?.error || error?.message || ''));

async function fetchDirectoryAction(payload) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await base44.functions.invoke('directoryListingProfile', payload);
      if (res.data?.error) throw new Error(res.data.error);
      return res.data || {};
    } catch (error) {
      lastError = error;
      if (!isBusyError(error) || attempt === 2) throw error;
      await sleep(600 * (2 ** attempt) + Math.floor(Math.random() * 500));
    }
  }
  throw lastError;
}

export async function loadPublicDirectoryState({ force = false } = {}) {
  const cached = readStored();
  if (!force && cached && Date.now() - cached.savedAt < FRESH_MS) return cached.listings;
  if (inFlight) return inFlight;

  inFlight = fetchDirectoryAction({ action: 'public_list' })
    .then(data => store(data?.listings))
    .catch(error => {
      // If Base44 is briefly busy, a previously cached public snapshot is preferable
      // to a blank Directory. Authoritative edits still go through the live backend.
      if (cached?.listings) return cached.listings;
      throw error;
    })
    .finally(() => { inFlight = null; });

  return inFlight;
}

// Detail views can reuse a fresh public snapshot but never need to fetch the
// whole Directory. Scoped responses are not persisted to browser storage.
export async function loadPublicDirectoryListing(listingSlug) {
  if (!listingSlug) return {};
  const cached = readStored();
  const entry = Object.hasOwn(cached?.listings || {}, listingSlug) ? cached.listings[listingSlug] : null;
  if (entry && Date.now() - cached.savedAt < FRESH_MS) return entry;
  if (listingsInFlight.has(listingSlug)) return listingsInFlight.get(listingSlug);

  const request = fetchDirectoryAction({ action: 'public_get', listingSlug })
    .catch(error => {
      if (entry && isBusyError(error)) return entry;
      throw error;
    })
    .finally(() => {
      if (listingsInFlight.get(listingSlug) === request) listingsInFlight.delete(listingSlug);
    });
  listingsInFlight.set(listingSlug, request);
  return request;
}

// Protected profile reads deliberately bypass the persistent localStorage Directory cache.
// This keeps the future protected-contact pilot from re-persisting legacy contact details
// in the browser while leaving the current live Directory cache untouched until rollout.
export async function loadProtectedPublicClub(listingSlug) {
  const res = await base44.functions.invoke('directoryListingProfile', {
    action:'protected_public_get',
    listingSlug,
  });
  if (res.data?.error) throw new Error(res.data.error);
  return res.data || null;
}
