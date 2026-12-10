import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2, CheckCircle2, Clock3, PlusCircle, Search, ShieldCheck } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { directoryRetryDelay, unwrapDirectoryResult, useDirectoryRetryCountdown } from '@/lib/directoryReadPolicy';
import { useAuth } from '@/lib/AuthContext';
import { directoryClubs, irelandCounties } from '@/data/directorySeed';
import PublicDirectoryHeader from '@/components/public/PublicDirectoryHeader';
import PublicCopyrightFooter from '@/components/public/PublicCopyrightFooter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import Seo from '@/components/public/Seo';
import { loadPublicDirectoryState } from '@/lib/public-directory-cache';
import { DIRECTORY_CATEGORY_FALLBACK, isClubCategory, loadDirectoryCategories } from '@/lib/directory-categories';

const normalise = value => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const LISTING_TYPE_HINTS = {
  club: 'A club, regular playing group or place where people can play.',
  tournaments_events: 'An organiser running tournaments, competitions or standalone events.',
  coaching: 'A coach, clinic or coaching provider.',
  holidays: 'Pickleball holidays, camps, retreats or organised trips.',
  equipment: 'Equipment, retail or another pickleball supplier.',
  other: 'Another pickleball service or organisation.',
};

export default function AddDirectoryClub() {
  const { user, isAuthenticated, isLoadingAuth, authChecked } = useAuth();
  const navigate = useNavigate();
  const isSuperAdmin = user?.role === 'admin';
  const [clubName, setClubName] = useState('');
  const [listingType, setListingType] = useState('club');
  const [categories, setCategories] = useState(DIRECTORY_CATEGORY_FALLBACK);
  const [serviceArea, setServiceArea] = useState('');
  const [existingSearch, setExistingSearch] = useState('');
  const [county, setCounty] = useState('');
  const [town, setTown] = useState('');
  const [primaryVenue, setPrimaryVenue] = useState('');
  const [address, setAddress] = useState('');
  const [venuePostcode, setVenuePostcode] = useState('');
  const [website, setWebsite] = useState('');
  const [facebook, setFacebook] = useState('');
  const [instagram, setInstagram] = useState('');
  const [claimantName, setClaimantName] = useState('');
  const [claimantRole, setClaimantRole] = useState('');
  const [claimantEmail, setClaimantEmail] = useState('');
  const [claimantPhone, setClaimantPhone] = useState('');
  const [publishContact, setPublishContact] = useState(true);
  const [networkUpdatesOptIn, setNetworkUpdatesOptIn] = useState(false);
  const [notes, setNotes] = useState('');
  const [request, setRequest] = useState(null);
  const [dynamicClubs, setDynamicClubs] = useState([]);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const returnTo = '/directory/add';
  const loginHref = `/login?mode=directory&returnTo=${encodeURIComponent(returnTo)}`;
  const registerHref = `/register?mode=directory&returnTo=${encodeURIComponent(returnTo)}`;

  useEffect(() => {
    let active = true;
    loadDirectoryCategories().then(rows => { if (active) setCategories(rows); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!user || user.role === 'admin') return;
    setClaimantName(current => current || user.full_name || user.display_name || '');
  }, [user]);

  const draftKey = user?.id ? `rallyhub-directory-add-draft-v2:${user.id}` : '';
  useEffect(() => {
    if (!draftKey || isSuperAdmin) return;
    try {
      const savedDraft = JSON.parse(localStorage.getItem(draftKey) || 'null');
      if (!savedDraft || typeof savedDraft !== 'object') return;
      setClubName(savedDraft.clubName || ''); setListingType(savedDraft.listingType || 'club'); setServiceArea(savedDraft.serviceArea || '');
      setCounty(savedDraft.county || ''); setTown(savedDraft.town || ''); setPrimaryVenue(savedDraft.primaryVenue || ''); setAddress(savedDraft.address || '');
      setVenuePostcode(savedDraft.venuePostcode || ''); setWebsite(savedDraft.website || ''); setFacebook(savedDraft.facebook || ''); setInstagram(savedDraft.instagram || '');
      setClaimantName(savedDraft.claimantName || user?.full_name || user?.display_name || ''); setClaimantRole(savedDraft.claimantRole || ''); setClaimantPhone(savedDraft.claimantPhone || '');
      setPublishContact(savedDraft.publishContact !== false); setNetworkUpdatesOptIn(savedDraft.networkUpdatesOptIn === true); setNotes(savedDraft.notes || '');
    } catch {}
  }, [draftKey, isSuperAdmin, user?.full_name, user?.display_name]);

  useEffect(() => {
    if (!draftKey || isSuperAdmin || !isAuthenticated) return undefined;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(draftKey, JSON.stringify({clubName,listingType,serviceArea,county,town,primaryVenue,address,venuePostcode,website,facebook,instagram,claimantName,claimantRole,claimantPhone,publishContact,networkUpdatesOptIn,notes,savedAt:Date.now()}));
      } catch {}
    }, 300);
    return () => window.clearTimeout(timer);
  }, [draftKey,isSuperAdmin,isAuthenticated,clubName,listingType,serviceArea,county,town,primaryVenue,address,venuePostcode,website,facebook,instagram,claimantName,claimantRole,claimantPhone,publishContact,networkUpdatesOptIn,notes]);

  const needsListingSearch=existingSearch.trim().length>=2||clubName.trim().length>=2;
  useEffect(() => {
    if(!needsListingSearch)return;
    let active = true;
    loadPublicDirectoryState()
      .then(listings => {
        if (!active) return;
        const known = Object.entries(listings || {}).filter(([, state]) => state?.base).map(([slug, state]) => ({ ...state.base, slug }));
        setDynamicClubs(known);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [needsListingSearch]);

  useEffect(() => {
    if (!isAuthenticated || user?.role === 'admin') return;
    let active = true;
    setLoadingStatus(true);
    base44.functions.invoke('directoryClaim', { action: 'new_status' })
      .then(res => {
        if (!active) return;
        if (res.data?.error) throw new Error(res.data.error);
        setRequest(res.data?.request || null);
      })
      .catch(err => {
        if (active) setError(err?.response?.data?.error || (Number(err?.response?.status) === 429 ? 'Could not check your existing request yet. Please wait one minute and refresh before submitting.' : err.message || 'Could not load your directory request status.'));
      })
      .finally(() => { if (active) setLoadingStatus(false); });
    return () => { active = false; };
  }, [isAuthenticated, user?.role]);

  const knownClubs = useMemo(() => {
    const bySlug = new Map();
    [...directoryClubs, ...dynamicClubs].forEach(club => {
      if (!club?.slug) return;
      bySlug.set(club.slug, club);
    });
    return [...bySlug.values()];
  }, [dynamicClubs]);

  const existingMatches = useMemo(() => {
    const needle = normalise(existingSearch);
    if (needle.length < 2) return [];
    return knownClubs
      .filter(club => normalise(`${club.name} ${club.town || ''} ${club.county || ''}`).includes(needle))
      .slice(0, 6);
  }, [existingSearch, knownClubs]);

  const selectedCategory = useMemo(() => categories.find(item => item.key === listingType) || categories.find(item => item.key === 'club') || DIRECTORY_CATEGORY_FALLBACK[0], [categories, listingType]);
  const clubListing = isClubCategory(selectedCategory);
  const formCategories = useMemo(() => categories.filter(item => item.active !== false && item.showListingForm !== false).sort((a,b)=>(a.sortOrder||100)-(b.sortOrder||100)), [categories]);

  const exactExisting = useMemo(() => {
    if (!clubName.trim() || (selectedCategory?.locationMode === 'county' && !county)) return null;
    return knownClubs.find(club => (club.listingType || 'club') === listingType && normalise(club.name) === normalise(clubName) && (selectedCategory?.locationMode !== 'county' || normalise(club.county) === normalise(county))) || null;
  }, [listingType, selectedCategory?.locationMode, clubName, county, knownClubs]);

  const [submissionThrottle,setSubmissionThrottle]=useState(null);
  const submitRetrySeconds=useDirectoryRetryCountdown(submissionThrottle?.cause,submissionThrottle?.at||0);
  const submit = async event => {
    event.preventDefault();
    setError('');
    if (exactExisting||submitting||submitRetrySeconds) return;
    if (isSuperAdmin && !claimantEmail.trim() && !claimantPhone.trim()) {
      setError('For Super Admin outreach, enter either an email address or a mobile / WhatsApp number. You do not need both.');
      document.getElementById('claimantEmail')?.focus();
      return;
    }
    setSubmitting(true);
    try {
      if (isSuperAdmin) {
        const res = await base44.functions.invoke('directoryClaim', {
          action: 'admin_create_unclaimed',
          clubName,
          listingType,
          listingCategoryLabel: selectedCategory?.pluralLabel || selectedCategory?.label || '',
          serviceArea,
          county,
          town,
          primaryVenue,
          address,
          venuePostcode,
          website,
          facebook,
          instagram,
          contactName: claimantName,
          contactRole: claimantRole,
          contactEmail: claimantEmail,
          contactPhone: claimantPhone,
          publishContact,
          notes,
        });
        unwrapDirectoryResult(res);
        if (!res.data?.listingSlug) throw new Error('The listing was created but RallyHub did not return the listing address.');
        try { if (draftKey) localStorage.removeItem(draftKey); } catch {}
        navigate(`/directory/${res.data.listingSlug}/edit?created=1&guided=1`);
        return;
      }

      const res = await base44.functions.invoke('directoryClaim', {
        action: 'submit_new',
        clubName,
        listingType,
        listingCategoryLabel: selectedCategory?.pluralLabel || selectedCategory?.label || '',
        serviceArea,
        county,
        town,
        primaryVenue,
        address,
        venuePostcode,
        website,
        facebook,
        instagram,
        claimantName,
        claimantRole,
        claimantPhone,
        publishContact,
        networkUpdatesOptIn,
        notes,
      });
      unwrapDirectoryResult(res);
      try { if (draftKey) localStorage.removeItem(draftKey); } catch {}
      if (res.data?.status === 'approved' && res.data?.listingSlug) {
        navigate(`/directory/${res.data.listingSlug}/edit?created=1&guided=1`);
        return;
      }
      setRequest(res.data?.request || { status: 'pending', club_name: clubName, county, town });
    } catch (err) {
      const delay=directoryRetryDelay(err);
      if(delay){
        setSubmissionThrottle({cause:err,at:Date.now()});
        setError('Directory is temporarily busy. Your details are still here. Check whether a listing already exists before trying again.');
      }else{
        setError(err?.response?.data?.error||err?.message||'Could not submit the listing.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const pending = request?.status === 'pending';
  const approved = request?.status === 'approved';
  const rejected = request?.status === 'rejected';
  const removed = request?.status === 'removed';

  return (
    <>
      <Seo
        title="Add or Update a Pickleball Listing | RallyHub Ireland Directory"
        description="Add or update a RallyHub pickleball listing. Clubs and places to play remain the primary Directory experience, with coaching, events, holidays, equipment and other approved listings available too."
        path="/directory/add"
        robots="noindex,follow"
      />
      <div className="min-h-screen bg-background text-foreground">
      <PublicDirectoryHeader />
      <main className="container mx-auto px-4 py-8 max-w-5xl">
        <Link to="/directory" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6">
          <ArrowLeft className="w-4 h-4" /> Back to directory
        </Link>

        {!isSuperAdmin && (
          <section className="mb-6 rounded-2xl border border-primary/25 bg-primary/5 p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0"><Search className="w-5 h-5 text-primary" /></div>
              <div className="flex-1">
                <h1 className="text-2xl sm:text-3xl font-black">Add or update your club or listing</h1>
                <p className="mt-2 text-sm text-muted-foreground">Clubs and places to play are RallyHub's primary Directory experience. If your club is already listed, open it and choose <strong className="text-foreground">Update / claim the listing</strong>. Otherwise continue below to add a club, coach, event organiser, holiday, supplier or other approved pickleball listing.</p>
                <Label htmlFor="existingClubSearch" className="sr-only">Find your club</Label>
                <div className="relative mt-4">
                  <Search className="absolute left-3 top-3.5 w-4 h-4 text-muted-foreground" />
                  <Input id="existingClubSearch" value={existingSearch} onChange={e => setExistingSearch(e.target.value)} placeholder="Search by club, town or county" className="pl-9" />
                </div>
                {existingSearch.trim().length >= 2 && (
                  <div className="mt-3 space-y-2">
                    {existingMatches.length ? existingMatches.map(club => (
                      <Link key={club.slug} to={`/directory/${club.slug}`} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/70 px-4 py-3 hover:border-primary/40 transition-colors">
                        <div><p className="font-semibold">{club.name}</p><p className="text-xs text-muted-foreground">{[club.town, club.county].filter(Boolean).join(' · ')}</p></div>
                        <span className="text-xs font-bold text-primary">Open club</span>
                      </Link>
                    )) : <div className="rounded-xl border border-border bg-background/50 p-4 text-sm text-muted-foreground">No matching club found. You can add it below.</div>}
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
          <section className="glass rounded-2xl p-6 sm:p-8">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                <PlusCircle className="w-6 h-6 text-primary" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">RallyHub Directory</p>
                <h2 className="text-3xl font-black mt-1">{isSuperAdmin ? 'Add an unclaimed club or listing' : 'Add a new listing'}</h2>
                <p className="text-muted-foreground mt-2">
                  {isSuperAdmin
                    ? 'Use the same Directory intake for clubs and other pickleball listings. Choose the listing type first; county and venue details are required only where they are relevant.'
                    : "Choose what you are listing, send us the basic details and RallyHub will review it before it becomes public."}
                </p>
              </div>
            </div>

            {isLoadingAuth || !authChecked ? (
              <div className="mt-8 rounded-xl border border-border bg-background/40 p-5 text-sm text-muted-foreground">Checking your sign-in…</div>
            ) : !isAuthenticated ? (
              <div className="mt-8 rounded-2xl border border-border bg-background/40 p-6">
                <h2 className="text-xl font-bold">Sign in to submit a listing</h2>
                <p className="text-sm text-muted-foreground mt-2">
                  We require a verified RallyHub account so we know who submitted the listing and can contact you if we need to check the details. Submitting a Directory listing does not create RallyHub Club or player membership.
                </p>
                <div className="flex flex-wrap gap-3 mt-5">
                  <Link to={loginHref}><Button>Sign in</Button></Link>
                  <Link to={registerHref}><Button variant="outline">Create RallyHub account</Button></Link>
                </div>
              </div>
            ) : loadingStatus ? (
              <div className="mt-8 rounded-xl border border-border bg-background/40 p-5 text-sm text-muted-foreground">Loading your request status…</div>
            ) : !isSuperAdmin && pending ? (
              <div className="mt-8 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-6">
                <div className="flex items-center gap-2 text-amber-300"><Clock3 className="w-5 h-5" /><h2 className="font-bold">Club submitted for review</h2></div>
                <p className="text-sm text-muted-foreground mt-2">
                  Your submission for <strong className="text-foreground">{request.club_name}</strong> has been saved and is waiting for RallyHub review. It is <strong className="text-foreground">not public or searchable yet</strong>. We check for duplicates before publishing a new listing, and RallyHub has automatically notified an administrator. You do not need to email us separately.
                </p>
                <p className="text-xs text-muted-foreground mt-3">After approval, this page will change to show <strong className="text-foreground">Edit your listing</strong> and <strong className="text-foreground">View public listing</strong>.</p>
              </div>
            ) : !isSuperAdmin && approved ? (
              <div className="mt-8 rounded-2xl border border-green-400/30 bg-green-400/10 p-6">
                <div className="flex items-center gap-2 text-green-300"><CheckCircle2 className="w-5 h-5" /><h2 className="font-bold">Your club is now in the directory</h2></div>
                <p className="text-sm text-muted-foreground mt-2">RallyHub approved the club and gave your account directory-editor access. Complete the public listing now so players see accurate contact, venue and session information.</p>
                {request.approved_listing_slug && <div className="mt-5 flex flex-wrap gap-2"><Link to={`/directory/${request.approved_listing_slug}/edit`}><Button>Edit your listing</Button></Link><Link to={`/directory/${request.approved_listing_slug}`}><Button variant="outline">View public listing</Button></Link></div>}
              </div>
            ) : (
              <form onSubmit={submit} className="mt-8 space-y-5">
                {!isSuperAdmin && (rejected || removed) && (
                  <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm">
                    {removed
                      ? 'Your previous test/submitted listing is no longer published. You can submit another club if needed.'
                      : 'Your previous request was not added. You can submit again with corrected or clearer club information.'}
                  </div>
                )}
                {error && <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>}

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-3 sm:col-span-2">
                    <Label>What are you setting up?</Label>
                    <div role="radiogroup" aria-label="What are you setting up?" className="grid gap-2 sm:grid-cols-2">
                      {formCategories.map(item => <label key={item.key} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${listingType===item.key?'border-primary bg-primary/10 ring-1 ring-primary/20':'border-border bg-background/40 hover:border-primary/40'}`}>
                        <input type="radio" name="listingType" value={item.key} checked={listingType===item.key} onChange={() => { setListingType(item.key); setCounty(''); setTown(''); setPrimaryVenue(''); setAddress(''); setVenuePostcode(''); setServiceArea(''); }} className="mt-1 h-4 w-4 accent-primary" />
                        <span><span className="block text-sm font-bold text-foreground">{item.key==='holidays'?'Pickleball holiday / experience':item.label}</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">{LISTING_TYPE_HINTS[item.key] || 'A pickleball listing on RallyHub.'}</span></span>
                      </label>)}
                    </div>
                    <p className="text-xs text-muted-foreground">Choose the closest fit. RallyHub only shows the questions that are relevant to that type of listing.</p>
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="clubName">Club, business or listing name</Label>
                    <Input id="clubName" value={clubName} onChange={e => setClubName(e.target.value)} placeholder={clubListing ? 'e.g. Example Pickleball Club' : 'Public name for this listing'} required maxLength={180} />
                  </div>
                  {clubListing ? <>
                    <div className="space-y-2">
                      <Label htmlFor="county">County</Label>
                      <select id="county" value={county} onChange={e => setCounty(e.target.value)} required className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm">
                        <option value="">Select county</option>
                        {irelandCounties.map(item => <option key={item} value={item}>{item}</option>)}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="town">Town / area {isSuperAdmin && <span className="text-muted-foreground font-normal">(optional)</span>}</Label>
                      <Input id="town" value={town} onChange={e => setTown(e.target.value)} required={!isSuperAdmin} maxLength={120} />
                    </div>
                  </> : selectedCategory?.locationMode === 'service_area' ? <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="serviceArea">Area, destination or service coverage <span className="text-muted-foreground font-normal">(optional)</span></Label>
                    <Input id="serviceArea" value={serviceArea} onChange={e => setServiceArea(e.target.value)} placeholder="e.g. Nationwide, Munster, Dublin, Spain, Online" maxLength={180} />
                  </div> : null}
                </div>

                {exactExisting && (
                  <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm">
                    <p className="font-semibold text-foreground">We found this listing already.</p>
                    <p className="text-muted-foreground mt-1">Open the existing listing instead of creating another one. From there, choose <strong className="text-foreground">Update / claim the listing</strong>.</p>
                    <Link to={`/directory/${exactExisting.slug}`} className="inline-flex mt-3 font-semibold text-primary hover:underline">Open {exactExisting.name}</Link>
                  </div>
                )}

                {clubListing && <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="primaryVenue">Primary venue <span className="text-muted-foreground font-normal">(optional)</span></Label>
                    <Input id="primaryVenue" value={primaryVenue} onChange={e => setPrimaryVenue(e.target.value)} maxLength={220} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="address">Venue address <span className="text-muted-foreground font-normal">(optional)</span></Label>
                    <Input id="address" value={address} onChange={e => setAddress(e.target.value)} placeholder="Street / venue address" maxLength={320} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="venuePostcode">Eircode / postcode <span className="text-muted-foreground font-normal">(optional)</span></Label>
                    <Input id="venuePostcode" value={venuePostcode} onChange={e => setVenuePostcode(e.target.value.toUpperCase())} placeholder="e.g. V95 PD96 or BT…" maxLength={40} autoComplete="postal-code" />
                    <p className="text-xs text-muted-foreground">A full address or Eircode/postcode helps RallyHub place the venue accurately on the all-Ireland club map.</p>
                  </div>
                </div>}

                <div className="grid sm:grid-cols-3 gap-4">
                  <div className="space-y-2"><Label htmlFor="website">Website <span className="text-muted-foreground font-normal">(optional)</span></Label><Input id="website" value={website} onChange={e => setWebsite(e.target.value)} maxLength={320} /></div>
                  <div className="space-y-2"><Label htmlFor="facebook">Facebook <span className="text-muted-foreground font-normal">(optional)</span></Label><Input id="facebook" value={facebook} onChange={e => setFacebook(e.target.value)} maxLength={320} /></div>
                  <div className="space-y-2"><Label htmlFor="instagram">Instagram <span className="text-muted-foreground font-normal">(optional)</span></Label><Input id="instagram" value={instagram} onChange={e => setInstagram(e.target.value)} maxLength={320} /></div>
                </div>

                <div className="border-t border-border pt-5">
                  <h2 className="font-bold mb-4">{isSuperAdmin ? 'Listing contact' : 'About you'}</h2>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="space-y-2"><Label htmlFor="claimantName">{isSuperAdmin ? <>Contact name <span className="text-muted-foreground font-normal">(optional)</span></> : 'Your name'}</Label><Input id="claimantName" value={claimantName} onChange={e => setClaimantName(e.target.value)} required={!isSuperAdmin} maxLength={160} /></div>
                    <div className="space-y-2"><Label htmlFor="claimantRole">{isSuperAdmin ? 'Role / connection' : <>Your role / connection {!clubListing && <span className="text-muted-foreground font-normal">(optional)</span>}</>}</Label><Input id="claimantRole" value={claimantRole} onChange={e => setClaimantRole(e.target.value)} placeholder={clubListing?'e.g. Chairperson, organiser':'e.g. Organiser, travel provider'} required={!isSuperAdmin&&clubListing} maxLength={160} /></div>
                    <div className="space-y-2 sm:col-span-2"><Label htmlFor="claimantEmail">Email address {isSuperAdmin && <span className="text-muted-foreground font-normal">(email or mobile required)</span>}</Label>{isSuperAdmin ? <Input id="claimantEmail" type="email" autoComplete="email" value={claimantEmail} onChange={e => setClaimantEmail(e.target.value)} placeholder="Club contact email" required={!claimantPhone.trim()} /> : <Input id="claimantEmail" value={user?.email || ''} readOnly className="bg-background/40" />}<p className="text-xs text-muted-foreground">{isSuperAdmin ? 'Use whichever contact detail you actually have. Email alone is enough to create the unclaimed listing and send an email claim invitation.' : 'This is your signed-in RallyHub email. It is used for the review and, if you leave the public-contact option selected below, it will also appear on the approved club listing.'}</p></div>
                    <div className="space-y-2"><Label htmlFor="claimantPhone">{isSuperAdmin ? <>Mobile / WhatsApp number <span className="text-muted-foreground font-normal">(email or mobile required)</span></> : <>Mobile number {!clubListing && <span className="text-muted-foreground font-normal">(optional)</span>}</>}</Label><Input id="claimantPhone" type="tel" inputMode="tel" autoComplete="tel" value={claimantPhone} onChange={e => setClaimantPhone(e.target.value)} placeholder="e.g. 087 123 4567" required={isSuperAdmin?!claimantEmail.trim():clubListing} maxLength={80} /><p className="text-xs text-muted-foreground">{isSuperAdmin ? 'Optional when you have an email address. Add it when available for WhatsApp outreach and later identity matching.' : clubListing ? 'Enter the number and continue to the next field; it is saved when you submit the form.' : 'Optional. Your verified RallyHub email is enough to submit a non-club listing.'}</p></div>
                  </div>
                  <label className="mt-4 flex items-start gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 cursor-pointer">
                    <input type="checkbox" checked={publishContact} onChange={e => setPublishContact(e.target.checked)} className="mt-1 h-4 w-4 accent-primary" />
                    <span className="text-sm text-muted-foreground"><strong className="text-foreground">Use these as the public listing contact details.</strong> {isSuperAdmin ? 'They will appear on the club profile, while the email is also retained as the trusted contact for the future claim.' : 'If the listing is approved, show my submitted name, email and mobile on the club profile. Untick this if you want to add different public contact details later.'}</span>
                  </label>
                  <div className="space-y-2 mt-4"><Label htmlFor="notes">{listingType==='other'?'Tell us what you do':'Anything else we should know'} <span className="text-muted-foreground font-normal">(optional)</span></Label><Textarea id="notes" value={notes} onChange={e => setNotes(e.target.value)} rows={listingType==='other'?3:4} placeholder={listingType==='other'?'A short description helps RallyHub understand where your listing fits.':''} maxLength={1500} /></div>
                  {!isSuperAdmin && <label className="mt-4 flex items-start gap-3 rounded-xl border border-border bg-background/30 p-4 cursor-pointer">
                    <input type="checkbox" checked={networkUpdatesOptIn} onChange={e => setNetworkUpdatesOptIn(e.target.checked)} className="mt-1 h-4 w-4 accent-primary" />
                    <span className="text-sm text-muted-foreground"><strong className="text-foreground">Keep me connected with RallyHub.</strong> I’m happy to receive occasional directory, club-network and RallyHub updates by email. I can opt out at any time.</span>
                  </label>}
                </div>

                {!isSuperAdmin && <p className="text-xs text-muted-foreground">Your progress is automatically saved on this device while you complete the form.</p>}
                <p className="text-xs leading-5 text-muted-foreground">See how RallyHub handles your contact and listing details in our <Link to="/legal/privacy" target="_blank" rel="noreferrer" className="font-semibold text-primary underline">Privacy Policy</Link>. The <Link to="/legal/terms" target="_blank" rel="noreferrer" className="font-semibold text-primary underline">Directory Terms</Link> explain how free listings work.</p>
                <Button type="submit" disabled={submitting || submitRetrySeconds>0 || !!exactExisting} className="w-full sm:w-auto">
                  {submitting ? (isSuperAdmin ? 'Creating…' : clubListing ? 'Submitting…' : 'Saving…') : (isSuperAdmin ? 'Create unclaimed listing & continue' : clubListing ? 'Submit listing for review' : 'Save & continue')}
                </Button>
              </form>
            )}
          </section>

          <aside className="space-y-4">
            <div className="glass rounded-2xl p-5">
              <div className="flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-primary" /><h2 className="font-bold">Directory only</h2></div>
              <p className="text-sm text-muted-foreground mt-3">{isSuperAdmin ? 'This creates a public Directory listing only. It remains unclaimed until an authorised representative signs in and claims it. It does not create a RallyHub tenant, RallyHub Club or player account.' : 'Adding an item here creates a request for a public Directory listing. It does not create a RallyHub tenant, RallyHub Club or player account.'}</p>
            </div>
            <div className="glass rounded-2xl p-5">
              <div className="flex items-center gap-2"><Building2 className="w-4 h-4 text-primary" /><h2 className="font-bold">Already listed?</h2></div>
              <p className="text-sm text-muted-foreground mt-3">Use the search above to open the existing club profile, then choose <strong className="text-foreground">Update / claim the listing</strong>. RallyHub will verify your connection before giving editing access.</p>
              <Link to="/directory" className="inline-flex mt-3 text-sm font-semibold text-primary hover:underline">Browse the club directory</Link>
            </div>
          </aside>
        </div>
      </main>
      <div className="px-4 pb-4"><PublicCopyrightFooter maxWidthClass="max-w-6xl" /></div>
      </div>
    </>
  );
}
