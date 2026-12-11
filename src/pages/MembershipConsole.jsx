import { invokeReadWithDeadline, shouldRetryRead, readRetryDelay, READ_STALE_MS, READ_GC_MS } from '@/lib/ccc/readResilience';
import React, { useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { UNSAFE_LocationContext } from 'react-router-dom';
import { membershipRateLimitSeconds } from '../../base44/functions/membershipApplication/applicationReads.mjs';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import PageHeader from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from 'sonner';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { paidSpondMissing, createSpondMemberWorkbook } from '@/lib/spondMemberExport';
import {
  AlertTriangle, CheckCircle2, ClipboardCopy, Columns3, Download, ExternalLink, FileText, Filter, Link2,
  Mail, MessageCircle, Pencil, Plus, Printer, RefreshCw, Save, Search, ShieldCheck, Users, WalletCards, X,
  Megaphone, Share2, Send, Smartphone, UserCheck
} from 'lucide-react';

const EMPTY_FILTERS = { membershipStatus: 'all', paymentStatus: 'all', account: 'all', quality: 'all', sport: 'all', renewal: 'all', ageBand: 'all', field: 'all', fieldValue: '', dateFrom: '', dateTo: '' };

const label = value => String(value || '')
  .replaceAll('_', ' ')
  .replace(/\b\w/g, c => c.toUpperCase());

const parseJson = (value, fallback = {}) => {
  try { return JSON.parse(value || '{}'); } catch { return fallback; }
};

const money = (value, currency = 'EUR') => {
  if (value === null || value === undefined || value === '') return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(value) || 0);
  } catch {
    return `${currency} ${Number(value) || 0}`;
  }
};

const dateLabel = value => {
  if (!value) return '—';
  try {
    return new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T12:00:00Z`));
  } catch {
    return String(value);
  }
};

const whatsappNumber = value => {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `353${digits.slice(1)}`;
  if (digits.startsWith('3530')) digits = `353${digits.slice(4)}`;
  return digits;
};

const cellValue = (row, key, currency) => {
  const value = row?.[key];
  if (key === 'membership_fee') return money(value, currency);
  if (key === 'linked') return value ? 'Linked' : 'Not linked';
  if (key === 'quality_count') return Number(value || 0) === 0 ? 'Complete' : String(value);
  if (['membership_status', 'payment_status', 'membership_type', 'relationship_type'].includes(key)) return label(value);
  if (key === 'external_rating' && value !== null && value !== undefined && value !== '') return Number(value).toFixed(2);
  return value ?? '—';
};

function StatCard({ title, value, icon: Icon, onClick, active, note, disabled = false }) {
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className={`glass rounded-xl p-3 sm:p-4 text-left transition min-h-[104px] ${disabled ? 'cursor-default opacity-80' : 'hover:border-primary/40 active:scale-[0.99]'} ${active ? 'ring-1 ring-primary/40 bg-primary/5' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] sm:text-xs font-semibold text-muted-foreground leading-tight">{title}</span>
        {Icon ? <Icon className="w-4 h-4 text-primary shrink-0" /> : null}
      </div>
      <div className="mt-2 text-2xl font-black">{value}</div>
      {note ? <div className="mt-1 text-[10px] sm:text-[11px] leading-tight text-muted-foreground">{note}</div> : null}
    </button>
  );
}

function Info({ title, value, sensitive = false }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
        {title}{sensitive ? ' · private' : ''}
      </div>
      <div className="mt-0.5 text-sm break-words">{value || '—'}</div>
    </div>
  );
}

export default function MembershipConsole() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canManage = user?.role === 'admin' || user?.active_club_role === 'club_admin';

  const routerLocation = useContext(UNSAFE_LocationContext)?.location;
  const [focusedOverride, setFocusedOverride] = useState(null);
  const focusKey = routerLocation?.key;
  const applicationsOnly = focusedOverride?.key === focusKey && focusedOverride !== null ? focusedOverride.value
    : (routerLocation?.hash ?? window.location.hash) === '#membership-applications';
  const [remainingRetrySeconds, setRemainingRetrySeconds] = useState(0);
  const autoApplicationRetry = useRef(false);

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [sortField, setSortField] = useState('full_name');
  const [sortDirection, setSortDirection] = useState('asc');
  const [visibleFields, setVisibleFields] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [savedListId,setSavedListId]=useState('');
  const [excludeListId,setExcludeListId]=useState('');
  const [savedListName,setSavedListName]=useState('');
  const [savedListsOpen,setSavedListsOpen]=useState(false);
  const [venueHostsOpen,setVenueHostsOpen]=useState(false);
  const [waitingSummaryOpen,setWaitingSummaryOpen]=useState(false);
  const [listBusy,setListBusy]=useState(false);
  const scope={tenant_id:user?.active_tenant_id,club_id:user?.active_club_id,activity_id:'general_campaign'};
  const {data:savedLists=[],refetch:reloadSavedLists,isError:savedListsError,isSuccess:savedListsReady}=useQuery({
    queryKey:['membership-saved-lists',scope.tenant_id,scope.club_id],
    enabled:canManage&&savedListsOpen&&!!scope.tenant_id&&!!scope.club_id,
    queryFn:async()=>{const result=await base44.entities.ClubCampaignAudience.filter(scope,'-updated_date',500);if(result.length>=500)throw Error('Saved list limit reached');return result.filter(a=>a.status==='saved').map(a=>{const ids=JSON.parse(a.recipient_ids_json||'[]');if(!Array.isArray(ids)||ids.some(id=>typeof id!=='string'))throw Error('Invalid saved list');return a;});}
  });
  const listIds=a=>{const ids=JSON.parse(a?.recipient_ids_json||'[]');if(!Array.isArray(ids)||ids.some(id=>typeof id!=='string'))throw Error('Invalid saved list');return ids;};
  const excluded=useMemo(()=>new Set(listIds(savedLists.find(a=>a.id===excludeListId))),[savedLists,excludeListId]);
  useEffect(()=>{setSelected(new Set());setSavedListId('');setExcludeListId('');setSavedListName('');},[scope.tenant_id,scope.club_id]);

  const [personId, setPersonId] = useState('');
  const [detailOpen, setDetailOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [applicationBusyId, setApplicationBusyId] = useState('');
  const [editApplicant,setEditApplicant]=useState(null);
  const [editApplicantForm,setEditApplicantForm]=useState({fullName:'',email:'',mobile:''});
  const [venueHostDrafts,setVenueHostDrafts]=useState({});
  const [venueHostBusy,setVenueHostBusy]=useState('');
  const [communicationPreview, setCommunicationPreview] = useState(null);
  const [approvedFollowUp, setApprovedFollowUp] = useState(null);
  const [previewChannel, setPreviewChannel] = useState('email');
  const [editPerson, setEditPerson] = useState({});
  const [editMembership, setEditMembership] = useState(/** @type {Record<string, string | number | boolean | null>} */ ({}));
  const [editSports, setEditSports] = useState([]);
  const [trainingOpen, setTrainingOpen] = useState(false);
  const [qualificationOpen, setQualificationOpen] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [membershipSourceOpen, setMembershipSourceOpen] = useState(false);
  const [membershipSourceBusy, setMembershipSourceBusy] = useState('');
  const [membershipSourceCredentialReference, setMembershipSourceCredentialReference] = useState('');
  const [membershipSourceClubs, setMembershipSourceClubs] = useState([]);
  const [membershipSourceClubId, setMembershipSourceClubId] = useState('');
  const [membershipSourcePreview, setMembershipSourcePreview] = useState(null);
  const [spondExportSelection, setSpondExportSelection] = useState([]);
  const [spondExportBusy, setSpondExportBusy] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastBusy, setBroadcastBusy] = useState(false);
  const [broadcastResult, setBroadcastResult] = useState(null);
  const [broadcastForm, setBroadcastForm] = useState({
    title: '', message: '', linkUrl: '', audienceType: 'all_active', whatsappGroupKey: '',
    sendPush: true, includeWhatsApp: true, pinned: false
  });
  const [newMember, setNewMember] = useState({
    full_name: '', primary_email: '', mobile: '', date_of_birth: '', member_id: '',
    membership_season: '', membership_type: '', membership_status: 'pending_payment',
    relationship_type: 'member', payment_status: 'pending', membership_fee: '',
    join_date: '', emergency_contact_name: '', emergency_contact_relationship: '', emergency_mobile: '',
    sport_ids: []
  });
  const [training, setTraining] = useState({ trainingName: '', sportId: '', status: 'completed', completionDate: '', provider: '', levelCategory: '', notes: '' });
  const [qualification, setQualification] = useState({ title: '', sportId: '', verificationStatus: 'unverified', level: '', governingBody: '', awardDate: '', expiryDate: '', notes: '' });

  const membershipRead = (name, payload) => invokeReadWithDeadline((service,args)=>base44.functions.invoke(service,args),name,payload);

  const {data:venueHostConfig={venues:[]},isFetching:venueHostsFetching,isError:venueHostsError,isSuccess:venueHostsReady,refetch:retryVenueHosts}=useQuery({
    queryKey:['membership-venue-hosts',user?.active_tenant_id,user?.active_club_id],
    queryFn:async()=>{const res=await membershipRead('membershipApplication',{action:'admin_venue_hosts_get'});if(res.data?.error)throw new Error(res.data.error);return res.data||{venues:[]}},
    enabled:canManage&&venueHostsOpen&&!!user?.active_tenant_id&&!!user?.active_club_id,staleTime:5*60_000,retry:false,refetchOnWindowFocus:false
  });
  const saveVenueHosts=async(venue)=>{
    const existing=(venueHostConfig.venues||[]).find(row=>row.venue_key===venue);
    const value=venueHostDrafts[venue]??(existing?.host_emails||[]).join(', ');
    const emails=value.split(/[,;\n]+/).map(s=>s.trim()).filter(Boolean);
    setVenueHostBusy(venue);
    try{
      const res=await base44.functions.invoke('membershipApplication',{action:'admin_venue_hosts_set',venue,emails});
      if(res.data?.error)throw new Error(res.data.error);
      await queryClient.invalidateQueries({queryKey:['membership-venue-hosts']});
      toast.success(label(venue)+' host recipients saved');
    }catch(err){toast.error(err?.response?.data?.error||err?.message||'Unable to save host recipients')}
    finally{setVenueHostBusy('')}
  };

  const {
    data: loadedApplications, isFetching: applicationsFetching,
    isError: applicationsError, error: applicationError, errorUpdatedAt, refetch: loadApplications
  } = useQuery({
    queryKey: ['membership-applications', user?.active_tenant_id, user?.active_club_id],
    retry: false,
    staleTime: READ_STALE_MS,
    gcTime: READ_GC_MS,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retryOnMount: false,
    refetchOnMount: query => membershipRateLimitSeconds(query.state.error, query.state.errorUpdatedAt) === null,
    queryFn: async () => {
      const response = await membershipRead('membershipApplication', { action: 'admin_list' });
      if (response.data?.error) throw Object.assign(new Error(response.data.error), { data: response.data });
      return response.data || { applications: [], counts: {} };
    },
    enabled: canManage
  });
  const applicationData = loadedApplications ?? { applications: [], counts: {} };
  const retrySeconds = applicationsError ? membershipRateLimitSeconds(applicationError, errorUpdatedAt) : null;
  const retryAt = retrySeconds === null ? 0 : errorUpdatedAt + retrySeconds * 1000;
  const applicationPaused = retryAt > Date.now();
  const refetchApplications = () => applicationPaused ? Promise.resolve(null) : loadApplications({ cancelRefetch: false });
  const loadMemberPanels = canManage && !applicationsOnly &&
    (!!loadedApplications || applicationsError) && !retryAt && !applicationData.paymentLinksDeferred;
  useEffect(() => { autoApplicationRetry.current = false; }, [user?.active_tenant_id, user?.active_club_id]);
  useEffect(() => {
    if (!retryAt || !canManage) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setRemainingRetrySeconds(remaining);
      if (!remaining) clearInterval(interval);
    };
    const interval = setInterval(tick, 500);
    tick();
    const timer = setTimeout(() => {
      tick();
      if (autoApplicationRetry.current) return;
      autoApplicationRetry.current = true;
      void loadApplications({ cancelRefetch: false });
    }, Math.max(0, retryAt - Date.now()) + 100);
    return () => { clearInterval(interval); clearTimeout(timer); };
  }, [retryAt, canManage, loadApplications]);

  const { data: meta = {}, isLoading: metaLoading, isError: metaError, refetch: retryMeta } = useQuery({
    queryKey: ['membership-console-meta', user?.active_tenant_id, user?.active_club_id],
    retry: shouldRetryRead,
    retryDelay: readRetryDelay,
    staleTime: READ_STALE_MS,
    gcTime: READ_GC_MS,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const response = await membershipRead('membershipRecord', { action: 'admin_meta' });
      if (response.data?.error) throw new Error(response.data.error);
      return response.data || {};
    },
    enabled: loadMemberPanels
  });

  const { data: membershipSourceData = {}, refetch: refetchMembershipSource } = useQuery({
    queryKey: ['membership-source-status', user?.active_tenant_id, user?.active_club_id],
    queryFn: async () => {
      const response = await base44.functions.invoke('membershipSource', { action: 'status' });
      if (response.data?.error) throw new Error(response.data.error);
      return response.data || {};
    },
    enabled: canManage && membershipSourceOpen,
    retry: false, staleTime: 5*60_000, refetchOnWindowFocus:false
  });

  const { data: broadcastData = { groups: [], broadcasts: [], audience: {} }, refetch: refetchBroadcasts } = useQuery({
    queryKey: ['club-broadcasts', user?.active_tenant_id, user?.active_club_id],
    queryFn: async () => {
      const response = await base44.functions.invoke('clubBroadcast', { action: 'bootstrap' });
      if (response.data?.error) throw new Error(response.data.error);
      return response.data || { groups: [], broadcasts: [], audience: {} };
    },
    enabled: canManage && broadcastOpen,
    staleTime: 5*60_000,
    refetchOnWindowFocus: false,
    retry: false
  });

  const { data: listData = { rows: [], counts: {} }, isLoading: listLoading, isError: listError, refetch: refetchList } = useQuery({
    queryKey: ['membership-console-list', user?.active_tenant_id, user?.active_club_id],
    retry: shouldRetryRead,
    retryDelay: readRetryDelay,
    staleTime: READ_STALE_MS,
    gcTime: READ_GC_MS,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const response = await membershipRead('membershipRecord', { action: 'admin_list' });
      if (response.data?.error) throw new Error(response.data.error);
      return response.data || { rows: [], counts: {} };
    },
    enabled: loadMemberPanels
  });

  const { data: dashboardData = { counts: {} }, refetch: refetchDashboard } = useQuery({
    queryKey: ['membership-dashboard-counts', user?.active_tenant_id, user?.active_club_id],
    queryFn: async () => {
      const response = await membershipRead('membershipRecord', { action: 'admin_dashboard_counts' });
      if (response.data?.error) throw new Error(response.data.error);
      return response.data || { counts: {} };
    },
    enabled: loadMemberPanels,
    staleTime: READ_STALE_MS,
    retry: false,
    refetchOnWindowFocus: false
  });

  const { data: waitingListData, isFetching: waitingSummaryFetching, isError: waitingSummaryError, refetch: retryWaitingSummary } = useQuery({
    queryKey: ['waiting-list-count', user?.active_tenant_id, user?.active_club_id],
    queryFn: async () => {
      const response = await base44.functions.invoke('waitingList', { action: 'admin_count' });
      if (response.data?.error) throw new Error(response.data.error);
      return response.data || { counts: {} };
    },
    enabled: canManage && waitingSummaryOpen && !!user?.active_tenant_id && !!user?.active_club_id,
    staleTime: READ_STALE_MS,
    retry: false,
    refetchOnWindowFocus: false
  });

  const { data: detail = null, isLoading: detailLoading, error: detailError, refetch: refetchDetail } = useQuery({
    queryKey: ['membership-console-detail', personId, user?.active_tenant_id, user?.active_club_id],
    queryFn: async () => {
      const response = await Promise.race([base44.functions.invoke('membershipRecord', { action: 'admin_detail', personId }), new Promise((_, reject) => setTimeout(() => reject(new Error('Member record request timed out')), 15000))]);
      if (response.data?.error) throw new Error(response.data.error);
      return response.data?.record || null;
    },
    enabled: canManage && !!personId && detailOpen,
    retry: false
  });

  useEffect(() => {
    if (!meta.fieldCatalog?.length || visibleFields.length) return;
    const defaultView = (meta.savedViews || []).find(view => view.is_default);
    if (defaultView) {
      setVisibleFields(defaultView.visible_fields?.length ? defaultView.visible_fields : meta.fieldCatalog.filter(f => f.default).map(f => f.key));
      setFilters({ ...EMPTY_FILTERS, ...parseJson(defaultView.filters_json, {}) });
      setSortField(defaultView.sort_field || 'full_name');
      setSortDirection(defaultView.sort_direction || 'asc');
    } else {
      setVisibleFields(meta.fieldCatalog.filter(field => field.default).map(field => field.key));
    }
  }, [meta.fieldCatalog, meta.savedViews, visibleFields.length]);

  useEffect(() => {
    if (!detail || !editOpen) return;
    setEditPerson({ ...detail.person });
    setEditMembership({ ...detail.membership, membership_category: detail.relationship?.membership_category || '' });
    setEditSports((meta.sports || []).map(sport => {
      const existing = (detail.sportProfiles || []).find(profile => String(profile.sport_id) === String(sport.id));
      const ratingMeta = parseJson(existing?.rating_metadata_json, {});
      return existing ? {
        ...existing,
        rating_system: existing.rating_system || sport.settings?.rating?.system || '',
        external_rating_id: existing.external_rating_id || existing.dupr_id || '',
        rating_value: existing.rating_value ?? existing.dupr_doubles_rating ?? existing.dupr_rating ?? '',
        rating_metadata: {
          ...ratingMeta,
          ...(ratingMeta.singles === undefined && existing.dupr_singles_rating !== undefined ? { singles: existing.dupr_singles_rating } : {}),
          ...(ratingMeta.doubles === undefined && existing.dupr_doubles_rating !== undefined ? { doubles: existing.dupr_doubles_rating } : {})
        }
      } : {
        sport_id: sport.id,
        status: 'active',
        experience_type: 'current',
        skill_level: '',
        playing_category: '',
        preferred_side: '',
        rating_system: sport.settings?.rating?.system || '',
        external_rating_id: '',
        rating_value: '',
        rating_metadata: {},
        notes: ''
      };
    }));
  }, [detail, editOpen, meta.sports]);

  useEffect(() => {
    if (!meta.defaults && !(meta.sports || []).length) return;
    setNewMember(previous => {
      const sportIds = previous.sport_ids?.length
        ? previous.sport_ids
        : (meta.sports || []).filter(sport => sport.is_primary).map(sport => String(sport.id));
      return {
        ...previous,
        membership_season: previous.membership_season || meta.defaults?.membership_season || '',
        membership_fee: previous.membership_fee === '' && meta.defaults?.membership_fee != null ? String(meta.defaults.membership_fee) : previous.membership_fee,
        sport_ids: sportIds
      };
    });
  }, [meta.defaults, meta.sports]);

  useEffect(() => {
    const reference = membershipSourceData.connection?.credential_reference || membershipSourceData.defaultCredentialReference || '';
    if (reference) setMembershipSourceCredentialReference(reference);
    if (membershipSourceData.connection?.external_club_id) setMembershipSourceClubId(String(membershipSourceData.connection.external_club_id));
  }, [membershipSourceData.connection?.credential_reference, membershipSourceData.connection?.external_club_id, membershipSourceData.defaultCredentialReference]);

  useEffect(() => {
    if (broadcastForm.whatsappGroupKey || !(broadcastData.groups || []).length) return;
    const preferred = (broadcastData.groups || []).find(group => group.isDefault) || broadcastData.groups[0];
    if (preferred?.key) setBroadcastForm(previous => ({ ...previous, whatsappGroupKey: preferred.key }));
  }, [broadcastData.groups, broadcastForm.whatsappGroupKey]);

  const currency = meta.gateways?.find(g => g.is_default)?.currency || meta.gateways?.[0]?.currency || 'EUR';
  const gateway = meta.gateways?.find(g => g.is_default) || meta.gateways?.[0] || null;
  const primarySport = meta.sports?.find(s => s.is_primary) || meta.sports?.[0] || null;

  const invokeMembershipSource = async (action, payload = {}) => {
    const response = await base44.functions.invoke('membershipSource', { action, ...payload });
    if (response.data?.error) throw new Error(response.data.error);
    return response.data || {};
  };

  const discoverSpondMembershipClubs = async () => {
    setMembershipSourceBusy('discover');
    try {
      const data = await invokeMembershipSource('discover_clubs', {
        credentialReference: membershipSourceCredentialReference || undefined
      });
      setMembershipSourceClubs(data.clubs || []);
      if (!(data.clubs || []).length) toast.info('No Spond Clubs were returned for this account');
      else toast.success(`${data.clubs.length} Spond Club${data.clubs.length === 1 ? '' : 's'} available`);
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not read Spond Clubs');
    } finally {
      setMembershipSourceBusy('');
    }
  };

  const saveSpondMembershipSource = async () => {
    if (!membershipSourceClubId) return toast.error('Choose the Spond Club membership source');
    setMembershipSourceBusy('save');
    try {
      const data = await invokeMembershipSource('save_connection', {
        externalClubId: membershipSourceClubId,
        credentialReference: membershipSourceCredentialReference || undefined,
        sportId: primarySport?.id || undefined,
        connectionMode: 'credentials_login'
      });
      await refetchMembershipSource();
      setMembershipSourcePreview(null);
      toast.success(`Read-only Spond Club connection verified${data.memberCount != null ? ` · ${data.memberCount} source members` : ''}`);
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not save the Spond Club connection');
    } finally {
      setMembershipSourceBusy('');
    }
  };

  const verifySpondMembershipSource = async () => {
    setMembershipSourceBusy('verify');
    try {
      const data = await invokeMembershipSource('verify_connection');
      await refetchMembershipSource();
      toast.success(`Spond Club access verified${data.memberCount != null ? ` · ${data.memberCount} source members` : ''}`);
    } catch (error) {
      await refetchMembershipSource();
      toast.error(error?.response?.data?.error || error?.message || 'Could not verify Spond Club access');
    } finally {
      setMembershipSourceBusy('');
    }
  };

  const previewSpondMembershipMembers = async () => {
    setMembershipSourceBusy('preview');
    try {
      const data = await invokeMembershipSource('preview_members');
      setMembershipSourcePreview(data);
      setSpondExportSelection(paidSpondMissing(data.rallyhubMissing).map(member => member.person_id));
      await refetchMembershipSource();
      toast.success(`Preview loaded · ${data.counts?.total || 0} Spond source members · no records changed`);
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not preview Spond members');
    } finally {
      setMembershipSourceBusy('');
    }
  };

  const downloadSpondMemberBatch = async () => {
    const eligible = paidSpondMissing(membershipSourcePreview?.rallyhubMissing);
    const selected = eligible.filter(row => spondExportSelection.includes(row.person_id));
    if (!selected.length) return toast.error('No paid, missing Spond members selected. Run Preview Spond members first.');
    if (!window.confirm(`Generate a fresh Spond Club import workbook for ${selected.length} selected members?\n\nThe file uses Clare Pickleball Members as the primary group. Additional groups/subgroups must be assigned manually in Spond.\n\nOnly download the file; RallyHub will not create or modify Spond records.`)) return;
    setSpondExportBusy(true);
    try {
      const blob = await createSpondMemberWorkbook(selected);
      const date = new Date().toISOString().slice(0,10);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href=url; link.download=`Clare_Pickleball_Spond_Import_${date}_${selected.length}_members.xlsx`;
      document.body.appendChild(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      toast.success(`${selected.length}-member Spond import workbook downloaded. Import in Spond Club, then run a fresh reconciliation to verify.`,{duration:9000});
    } catch (error) {
      toast.error(error?.message || 'Spond import workbook generation failed.',{duration:9000});
    } finally {setSpondExportBusy(false);}
  };

  const disconnectSpondMembershipSource = async () => {
    if (!window.confirm('Disconnect this Spond Club membership source? This does not delete or change any member data.')) return;
    setMembershipSourceBusy('disconnect');
    try {
      await invokeMembershipSource('disconnect');
      setMembershipSourceClubs([]);
      setMembershipSourceClubId('');
      setMembershipSourcePreview(null);
      await refetchMembershipSource();
      toast.success('Spond Club membership source disconnected');
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not disconnect Spond Club');
    } finally {
      setMembershipSourceBusy('');
    }
  };

  const rows = useMemo(() => {
    const needle = deferredSearch.trim().toLowerCase();
    const result = (listData.rows || []).filter(row => {
      if (excluded.has(row.person_id)) return false;
      if (needle && ![
        row.full_name, row.email, row.mobile, row.member_id, row.external_rating_id, row.primary_sport,
        ...(row.alternate_names || [])
      ].some(value => String(value || '').toLowerCase().includes(needle))) return false;
      if (filters.membershipStatus !== 'all' && row.membership_status !== filters.membershipStatus) return false;
      if (filters.paymentStatus !== 'all' && row.payment_status !== filters.paymentStatus) return false;
      if (filters.account === 'linked' && !row.linked) return false;
      if (filters.account === 'unlinked' && row.linked) return false;
      if (filters.quality === 'issues' && Number(row.quality_count || 0) === 0) return false;
      if (filters.quality === 'complete' && Number(row.quality_count || 0) > 0) return false;
      if (filters.quality === 'duplicates' && !(row.quality_issues || []).includes('duplicate_review')) return false;
      if (filters.sport !== 'all' && !(row.sport_profiles || []).some(profile => String(profile.sport_id) === String(filters.sport))) return false;
      if (filters.renewal !== 'all' && row.renewal_state !== filters.renewal) return false;
      if (filters.ageBand !== 'all') {
        const age = Number(row.age);
        if (!Number.isFinite(age)) return false;
        if (filters.ageBand === '18_plus' && !(age >= 18 && age < 50)) return false;
        if (filters.ageBand === '50_plus' && !(age >= 50 && age < 65)) return false;
        if (filters.ageBand === '65_plus' && age < 65) return false;
      }
      if (filters.field !== 'all') {
        const field = (meta.fieldCatalog || []).find(item => item.key === filters.field);
        const rawValue = row?.[filters.field];
        if (field?.filterType === 'date') {
          const value = String(rawValue || '').slice(0, 10);
          if (!value) return false;
          if (filters.dateFrom && value < filters.dateFrom) return false;
          if (filters.dateTo && value > filters.dateTo) return false;
        } else if (field?.filterType === 'number') {
          const needleNumber = filters.fieldValue === '' ? null : Number(filters.fieldValue);
          if (needleNumber !== null && Number.isFinite(needleNumber) && Number(rawValue) !== needleNumber) return false;
        } else if (filters.fieldValue.trim()) {
          const value = Array.isArray(rawValue) ? rawValue.join(' ') : rawValue;
          if (!String(value ?? '').toLowerCase().includes(filters.fieldValue.trim().toLowerCase())) return false;
        }
      }
      return true;
    });
    result.sort((a, b) => {
      const av = a?.[sortField];
      const bv = b?.[sortField];
      const comparison = typeof av === 'number' && typeof bv === 'number'
        ? av - bv
        : String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true, sensitivity: 'base' });
      return sortDirection === 'desc' ? -comparison : comparison;
    });
    return result;
  }, [listData.rows, deferredSearch, filters, sortField, sortDirection, meta.fieldCatalog, excluded]);

  const exportRows = useMemo(() => selected.size ? rows.filter(row => selected.has(row.person_id)) : rows, [rows, selected]);

  if (!canManage) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-center">
        <div>
          <ShieldCheck className="w-10 h-10 mx-auto text-muted-foreground/40" />
          <p className="font-semibold mt-3">Membership administrator access required</p>
        </div>
      </div>
    );
  }

  const openMember = row => {
    if (!row?.person_id) return toast.error('Member record has no valid ID');
    setPersonId(String(row.person_id));
    setDetailOpen(true);
  };

  const applyQuickFilter = name => {
    if (name === 'active') setFilters({ ...EMPTY_FILTERS, membershipStatus: 'paid_active' });
    else if (name === 'pending') setFilters({ ...EMPTY_FILTERS, membershipStatus: 'pending_payment' });
    else if (name === 'unpaid') setFilters({ ...EMPTY_FILTERS, membershipStatus: 'pending_payment' });
    else if (name === 'issues') setFilters({ ...EMPTY_FILTERS, quality: 'issues' });
    else if (name === 'renewed') setFilters({ ...EMPTY_FILTERS, renewal: 'renewed' });
    else if (name === 'renewal-payment') setFilters({ ...EMPTY_FILTERS, renewal: 'awaiting_payment' });
    else if (name === 'not-renewed') setFilters({ ...EMPTY_FILTERS, renewal: listData.renewal?.windowStatus === 'closed' ? 'overdue' : 'not_renewed' });
    else setFilters(EMPTY_FILTERS);
  };

  const toggleSelected = id => {
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected(previous => {const next=new Set(previous);const all=rows.length&&rows.every(r=>next.has(r.person_id));for(const row of rows){if(all)next.delete(row.person_id);else next.add(row.person_id);}return next;});
  };
  const openSavedList=id=>{const list=savedLists.find(a=>a.id===id);if(!list)return;setSavedListId(id);setSavedListName(list.name);setSelected(new Set(listIds(list).filter(id=>!excluded.has(id))));};
  const changeExclusion=id=>{const ids=new Set(listIds(savedLists.find(a=>a.id===id)));setExcludeListId(id);setSelected(old=>new Set([...old].filter(x=>!ids.has(x))));};
  const persistList=async(mode)=>{
    if(listBusy||!savedListsReady||savedListsError)return;
    const name=savedListName.trim();const existing=savedLists.find(a=>a.id===savedListId);
    if(!name)return toast.error('Enter a list name');
    if(mode!=='new'&&!existing)return toast.error('Open a saved list first');
    if(mode!=='new'&&excludeListId)return toast.error('Clear the exclusion before updating an existing list, or save as a new list');
    if(savedLists.some(a=>a.name.trim().toLowerCase()===name.toLowerCase()&&(mode==='new'||a.id!==existing?.id)))return toast.error('A list with that name already exists');
    const allowed=new Set((listData.rows||[]).map(r=>r.person_id));
    const ids=[...new Set([...(mode==='add'?listIds(existing):[]),...selected])].filter(id=>allowed.has(id)&&!excluded.has(id));
    if(!ids.length)return toast.error('Select members first');
    if(mode!=='new'&&!window.confirm('Update '+existing.name+'? Existing campaign delivery records will not change.'))return;
    setListBusy(true);
    try{const data={...scope,name,recipient_ids_json:JSON.stringify(ids),recipient_count:ids.length,filters_json:JSON.stringify({source:'club_membership',exclude_list_id:excludeListId}),status:'saved'};
      if(mode==='new'){const row=await base44.entities.ClubCampaignAudience.create({...data,created_by_user_id:user.id});setSavedListId(row.id);}
      else await base44.entities.ClubCampaignAudience.update(existing.id,data);
      await reloadSavedLists();toast.success('Saved '+ids.length+' members. No messages sent.');
    }catch(e){toast.error(e.message||'Could not save list');}finally{setListBusy(false);}
  };

  const openBroadcast = () => {
    setBroadcastResult(null);
    setBroadcastOpen(true);
  };

  const selectedBroadcastUserIds = () => [...new Set(
    (listData.rows || [])
      .filter(row => selected.has(row.person_id) && row.linked_user_id)
      .map(row => String(row.linked_user_id))
  )];

  const publishBroadcast = async () => {
    if (!broadcastForm.title.trim() || !broadcastForm.message.trim()) return toast.error('Add a title and message');
    if (broadcastForm.audienceType === 'selected' && selected.size === 0) return toast.error('Select members in the membership list first');
    const audienceUserIds = broadcastForm.audienceType === 'selected' ? selectedBroadcastUserIds() : [];
    if (broadcastForm.audienceType === 'selected' && audienceUserIds.length === 0) return toast.error('The selected members are not linked to RallyHub accounts yet');
    setBroadcastBusy(true);
    try {
      const response = await base44.functions.invoke('clubBroadcast', {
        action: 'publish',
        title: broadcastForm.title.trim(),
        message: broadcastForm.message.trim(),
        linkUrl: broadcastForm.linkUrl.trim() || undefined,
        audienceType: broadcastForm.audienceType,
        audienceUserIds,
        whatsappGroupKey: broadcastForm.whatsappGroupKey || undefined,
        sendPush: broadcastForm.sendPush,
        includeWhatsApp: broadcastForm.includeWhatsApp,
        pinned: broadcastForm.pinned,
      });
      if (response.data?.error) throw new Error(response.data.error);
      setBroadcastResult(response.data);
      await refetchBroadcasts();
      queryClient.invalidateQueries({ queryKey: ['member-announcements'] });
      toast.success('Published in RallyHub' + (broadcastForm.sendPush ? ' and push alerts sent' : ''));
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not publish broadcast');
    } finally {
      setBroadcastBusy(false);
    }
  };

  const copyWhatsAppBroadcast = async () => {
    const text = broadcastResult?.whatsappText || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`WhatsApp message copied. Send it to ${broadcastResult?.whatsappGroupName || 'the chosen group'}.`);
    } catch {
      window.prompt('Copy WhatsApp message', text);
    }
  };

  const shareBroadcastToWhatsApp = async () => {
    const text = broadcastResult?.whatsappText || '';
    if (!text) return;
    const groupName = broadcastResult?.whatsappGroupName || 'the chosen WhatsApp group';
    if (navigator.share) {
      try {
        await navigator.share({ title: broadcastForm.title.trim() || 'Clare Pickleball update', text });
        toast.success(`Choose ${groupName} in WhatsApp`);
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    try { await navigator.clipboard.writeText(text); } catch {}
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    toast.success(`Message copied. Choose ${groupName} in WhatsApp.`);
  };

  const markWhatsAppPosted = async () => {
    const broadcastId = broadcastResult?.broadcast?.id;
    if (!broadcastId) return;
    try {
      const response = await base44.functions.invoke('clubBroadcast', { action:'mark_whatsapp_posted', broadcastId });
      if (response.data?.error) throw new Error(response.data.error);
      setBroadcastResult(previous => ({ ...previous, broadcast: response.data.broadcast }));
      await refetchBroadcasts();
      toast.success('WhatsApp post recorded');
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not record WhatsApp post');
    }
  };

  const applySavedView = view => {
    setVisibleFields(view.visible_fields?.length ? view.visible_fields : meta.fieldCatalog.filter(f => f.default).map(f => f.key));
    setFilters({ ...EMPTY_FILTERS, ...parseJson(view.filters_json, {}) });
    setSortField(view.sort_field || 'full_name');
    setSortDirection(view.sort_direction || 'asc');
    toast.success(`View “${view.name}” applied`);
  };

  const saveView = async () => {
    const name = window.prompt('Name this membership view');
    if (!name?.trim()) return;
    try {
      const response = await base44.functions.invoke('membershipRecord', {
        action: 'admin_save_view',
        name: name.trim(),
        visibleFields,
        filters,
        sortField,
        sortDirection
      });
      if (response.data?.error) throw new Error(response.data.error);
      await queryClient.invalidateQueries({ queryKey: ['membership-console-meta'] });
      toast.success('Membership view saved');
    } catch (error) {
      toast.error(error?.message || 'Could not save view');
    }
  };

  const updateRecord = async () => {
    setSaving(true);
    try {
      const response = await base44.functions.invoke('membershipRecord', {
        action: 'admin_update',
        personId,
        person: editPerson,
        membership: editMembership,
        sportProfiles: editSports,
        reason: 'Updated in Membership Console'
      });
      if (response.data?.error) throw new Error(response.data.error);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['membership-console-list'] }),
        queryClient.invalidateQueries({ queryKey: ['membership-console-detail', personId] }),
        queryClient.invalidateQueries({ queryKey: ['admin-membership-records'] }),
        queryClient.invalidateQueries({ queryKey: ['players'] })
      ]);
      setEditOpen(false);
      toast.success('Membership record updated');
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not update member');
    } finally {
      setSaving(false);
    }
  };

  const createMember = async () => {
    if (!newMember.full_name.trim()) return toast.error('Enter the member name');
    setSaving(true);
    try {
      const response = await base44.functions.invoke('membershipRecord', { action: 'admin_create_member', member: newMember });
      if (response.data?.error) throw new Error(response.data.error);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['membership-console-list'] }),
        queryClient.invalidateQueries({ queryKey: ['membership-console-meta'] }),
        queryClient.invalidateQueries({ queryKey: ['players'] })
      ]);
      setAddMemberOpen(false);
      setNewMember({
        full_name: '', primary_email: '', mobile: '', date_of_birth: '', member_id: '',
        membership_season: meta.defaults?.membership_season || '', membership_type: '',
        membership_status: 'pending_payment', relationship_type: 'member', payment_status: 'pending',
        membership_fee: meta.defaults?.membership_fee != null ? String(meta.defaults.membership_fee) : '',
        join_date: '', emergency_contact_name: '', emergency_contact_relationship: '', emergency_mobile: '',
        sport_ids: (meta.sports || []).filter(sport => sport.is_primary).map(sport => String(sport.id))
      });
      toast.success(response.data?.reusedExistingPerson ? 'Membership added to the existing RallyHub person' : 'Member added');
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not add member');
    } finally {
      setSaving(false);
    }
  };

  const activateLinkedClubAccess = async () => {
    const linkedUserId = detail?.person?.linked_user_id || detail?.player?.user_id;
    if (!personId || !linkedUserId || !canManage) return;
    if (!window.confirm('Activate ordinary Clare Pickleball member access for this already-linked account? No payment, membership or Directory permissions will be changed.')) return;
    setSaving(true);
    try {
      const response = await base44.functions.invoke('membershipRecord', {
        action: 'admin_connect_account', personId, userId: linkedUserId,
        identityConfirmedByAdmin: user?.role === 'admin'
      });
      if (response.data?.error) throw new Error(response.data.error);
      await Promise.all([
        refetchDetail(),
        queryClient.invalidateQueries({ queryKey: ['membership-console-list'] }),
        queryClient.invalidateQueries({ queryKey: ['all-users'] }),
        queryClient.invalidateQueries({ queryKey: ['all-club-user-accesses'] })
      ]);
      toast.success('Existing RallyHub account approved with ordinary Club Member access');
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not activate Club access');
    } finally {
      setSaving(false);
    }
  };

  const connectAccount = async () => {
    if (!personId) return;
    setSaving(true);
    try {
      const candidateResponse = await base44.functions.invoke('membershipRecord', { action: 'admin_account_candidate', personId });
      if (candidateResponse.data?.error) throw new Error(candidateResponse.data.error);
      if (candidateResponse.data?.alreadyLinked) {
        toast.success('This member is already linked to a RallyHub account');
        return;
      }
      const candidates = candidateResponse.data?.candidates || [];
      if (!candidates.length) {
        toast.info('No RallyHub account currently matches this member email');
        return;
      }
      if (candidates.length > 1) {
        toast.error('More than one RallyHub account matches this email. Review the user accounts before linking.');
        return;
      }
      const candidate = candidates[0];
      const recordName = detail?.person?.full_name || '';
      const candidateName = candidate.full_name || '';
      let verifyDateOfBirth = '';
      let verifyMobile = '';
      // Login display names may be usernames (e.g. oliviachambers). Compare canonical name characters, not spaces/case.
      const comparableName = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (recordName && candidateName && comparableName(recordName) !== comparableName(candidateName)) {
        const factor = window.prompt('The RallyHub account name is "' + candidateName + '" but the member record is "' + recordName + '". Enter the member\'s date of birth (YYYY-MM-DD) or mobile number to verify the link.');
        if (!factor) return;
        if (/^\d{4}-\d{2}-\d{2}$/.test(factor.trim())) verifyDateOfBirth = factor.trim();
        else verifyMobile = factor.trim();
      }
      if (!window.confirm('Link ' + candidate.email + ' to ' + (recordName || 'this member') + '? This grants member access to the active club.')) return;
      const response = await base44.functions.invoke('membershipRecord', {
        action: 'admin_connect_account', personId, userId: candidate.id, verifyDateOfBirth, verifyMobile
      });
      if (response.data?.error) throw new Error(response.data.error);
      await Promise.all([
        refetchDetail(),
        queryClient.invalidateQueries({ queryKey: ['membership-console-list'] }),
        queryClient.invalidateQueries({ queryKey: ['pending-approval-count'] })
      ]);
      toast.success('RallyHub account linked to the existing member');
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not link account');
    } finally {
      setSaving(false);
    }
  };

  const createMembershipPayment = async () => {
    if (!personId) return;
    setSaving(true);
    try {
      const response = await base44.functions.invoke('membershipRecord', { action: 'admin_create_membership_payment', personId });
      if (response.data?.error) throw new Error(response.data.error);
      const payment = response.data?.payment;
      if (payment?.checkout_url) {
        try {
          await navigator.clipboard.writeText(payment.checkout_url);
          toast.success(response.data?.reused ? 'Existing payment link copied' : 'Membership payment link created and copied');
        } catch {
          window.prompt('Copy this membership payment link', payment.checkout_url);
        }
      }
      await Promise.all([
        refetchDetail(),
        queryClient.invalidateQueries({ queryKey: ['membership-console-list'] })
      ]);
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not create payment link');
    } finally {
      setSaving(false);
    }
  };

  const verifyMembershipPayment = async () => {
    if (!personId) return;
    setSaving(true);
    try {
      const response = await base44.functions.invoke('membershipRecord', { action: 'admin_verify_membership_payment', personId });
      if (response.data?.error) throw new Error(response.data.error);
      await Promise.all([
        refetchDetail(),
        queryClient.invalidateQueries({ queryKey: ['membership-console-list'] })
      ]);
      toast.success(response.data?.status === 'paid' ? 'Membership payment confirmed and membership activated' : 'Payment status: ' + label(response.data?.status || 'pending'));
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not verify membership payment');
    } finally {
      setSaving(false);
    }
  };

  const previewApplicationReminder = async (application, channel = 'email') => {
    if (!application?.id) return;
    setApplicationBusyId(application.id);
    try {
      const response = await base44.functions.invoke('membershipApplication', {
        action: 'admin_preview_reminder',
        applicationId: application.id
      });
      if (response.data?.error) throw new Error(response.data.error);
      if (response.data?.alreadyPaid) {
        toast.success('This membership has already been paid');
        await refetchApplications();
        return;
      }
      setPreviewChannel(channel);
      setCommunicationPreview({ application, ...(response.data?.preview || {}) });
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not prepare the reminder preview');
    } finally {
      setApplicationBusyId('');
    }
  };

  const runApplicationAction = async (application, action, channel = '') => {
    if (!application?.id) return;
    setApplicationBusyId(application.id);
    try {
      const response = await base44.functions.invoke('membershipApplication', {
        action,
        applicationId: application.id,
        ...(channel ? { channel } : {})
      });
      if (response.data?.error) throw new Error(response.data.error);
      if (channel === 'whatsapp' && response.data?.message) {
        try {
          await navigator.clipboard.writeText(response.data.message);
          toast.success('WhatsApp reminder copied');
        } catch {
          window.prompt('Copy this WhatsApp reminder', response.data.message);
        }
      } else if (action === 'admin_send_reminder') {
        toast.success('Payment reminder email sent');
      } else if (action === 'admin_verify_payment') {
        toast.success(response.data?.application?.paymentStatus === 'paid' ? 'Payment confirmed and membership activated' : 'Payment status checked');
      } else if (action === 'admin_resend_confirmation') {
        toast.success('Membership confirmation resent');
      } else if (action === 'admin_mark_no_response') {
        toast.success('Application marked no response');
      }
      await Promise.all([
        refetchApplications(),
        queryClient.invalidateQueries({ queryKey: ['membership-console-list'] }),
        queryClient.invalidateQueries({ queryKey: ['membership-application-attention-count'] })
      ]);
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not update membership application');
    } finally {
      setApplicationBusyId('');
    }
  };

  const sendPreviewedCommunication = async channel => {
    const application = communicationPreview?.application;
    if (!application?.id) return;
    if (channel === 'email') {
      await runApplicationAction(application, 'admin_send_reminder', 'email');
      setCommunicationPreview(null);
      return;
    }
    const message = communicationPreview?.whatsapp?.message || '';
    const mobile = whatsappNumber(application.mobile);
    if (!message.trim()) return toast.error('No WhatsApp reminder is available for this application');
    if (mobile.length < 10 || mobile.length > 15) return toast.error('A valid applicant mobile number is required to open WhatsApp');
    window.open('https://wa.me/' + mobile + '?text=' + encodeURIComponent(message), '_blank', 'noopener,noreferrer');
    toast.info('WhatsApp message prepared. Press Send in WhatsApp to deliver it; RallyHub has not marked it as sent.');
    setCommunicationPreview(null);
  };

  const copyApplicationPaymentLink = async application => {
    if (!application?.paymentUrl) return;
    try {
      await navigator.clipboard.writeText(application.paymentUrl);
      toast.success('Membership payment link copied');
    } catch {
      window.prompt('Copy this membership payment link', application.paymentUrl);
    }
  };

  const createMembershipInvite = async () => {
    const contact = window.prompt('Applicant email OR mobile/WhatsApp number (required – the private membership link is locked to this contact)');
    if (contact === null) return;
    const value = contact.trim();
    if (!value) return toast.error('Enter the applicant email or mobile/WhatsApp number');
    const isEmail = value.includes('@');
    if (!isEmail && value.replace(/\D/g,'').length < 8) return toast.error('Enter a valid mobile/WhatsApp number');
    const recipientName = window.prompt('Applicant first name or full name (optional)') || '';
    setApplicationBusyId('membership-invite');
    try {
      const response = await base44.functions.invoke('membershipApplication', {
        action: 'admin_create_invite',
        recipientEmail: isEmail ? value : '',
        recipientMobile: isEmail ? '' : value,
        recipientName: recipientName.trim()
      });
      if (response.data?.error) throw new Error(response.data.error);
      try { await navigator.clipboard.writeText(response.data.magicInviteUrl); } catch {}
      if (isEmail) {
        toast.success(response.data.emailSent ? 'Membership invitation emailed and private link copied' : 'Private membership link copied. Email delivery failed, so send the copied link manually.');
      } else {
        const msg = `${recipientName ? `Hi ${recipientName.trim().split(/\s+/)[0]}, ` : ''}you are invited to complete your Clare Pickleball membership. Use this private link:\n${response.data.magicInviteUrl}\n\nThis link is tied to your mobile/WhatsApp number.`;
        window.open('https://wa.me/' + whatsappNumber(value) + '?text=' + encodeURIComponent(msg), '_blank', 'noopener,noreferrer');
        toast.success('Mobile-bound membership link created, copied and opened for WhatsApp');
      }
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not create membership invitation');
    } finally {
      setApplicationBusyId('');
    }
  };

  const approveMembershipRequest = async request => {
    if (!request?.id) return;
    setApplicationBusyId(`approval-${request.id}`);
    try {
      const response = await base44.functions.invoke('membershipApplication', { action: 'admin_approve_request', requestId: request.id });
      if (response.data?.error) throw new Error(response.data.error);
      try {
        await navigator.clipboard.writeText(response.data.magicInviteUrl);
        toast.success(response.data.emailSent ? 'Membership approved. Private link emailed and copied.' : 'Membership approved. Email delivery failed, so send the copied private link manually.');
      } catch {
        window.prompt(response.data.emailSent ? 'Membership approved and emailed. Copy the private link if needed:' : 'Membership approved but email delivery failed. Copy and send this private link:', response.data.magicInviteUrl);
      }
      await Promise.all([
        refetchApplications(),
        queryClient.invalidateQueries({ queryKey: ['membership-application-attention-count'] })
      ]);
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not approve membership request');
    } finally {
      setApplicationBusyId('');
    }
  };

  const openApplicantEditor=request=>{
    setEditApplicant(request);
    setEditApplicantForm({fullName:request.fullName||'',email:request.email||'',mobile:request.mobile||''});
  };
  const saveApplicantEditor=async()=>{
    if(!editApplicant)return;
    setApplicationBusyId('edit-'+editApplicant.id);
    try{
      const response=await base44.functions.invoke('membershipApplication',{action:'admin_edit_approved_request',requestId:editApplicant.id,...editApplicantForm});
      if(response.data?.error)throw new Error(response.data.error);
      await queryClient.invalidateQueries({queryKey:['membership-applications']});
      setEditApplicant(null);
      toast.success(response.data?.requiresNewInvite?'Details corrected. Old invitation revoked; use Resend private link.':'Applicant details updated');
    }catch(error){toast.error(error?.response?.data?.error||error?.message||'Could not update applicant details')}
    finally{setApplicationBusyId('')}
  };
  const resendApprovedInvite=async request=>{
    setApplicationBusyId('resend-'+request.id);
    try{
      const response=await base44.functions.invoke('membershipApplication',{action:'admin_resend_approved_invite',requestId:request.id});
      if(response.data?.error)throw new Error(response.data.error);
      toast[response.data?.emailSent?'success':'warning'](response.data?.emailSent?'Private membership link sent to '+response.data.recipientEmail:'New private link created but email delivery was not confirmed');
      await queryClient.invalidateQueries({queryKey:['membership-applications']});
    }catch(error){toast.error(error?.response?.data?.error||error?.message||'Could not resend private link')}
    finally{setApplicationBusyId('')}
  };

  const prepareApprovedFollowUp = async request => {
    setApplicationBusyId('followup-' + request.id);
    try {
      const response = await base44.functions.invoke('membershipApplication', {action:'admin_prepare_approved_followup',requestId:request.id});
      if(response.data?.error) throw new Error(response.data.error);
      setApprovedFollowUp({request,...response.data});
      await refetchApplications();
    } catch(error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not prepare approved membership payment');
    } finally { setApplicationBusyId(''); }
  };

  const emailApprovedFollowUp = async () => {
    if(!approvedFollowUp?.request?.id) return;
    setApplicationBusyId('followup-' + approvedFollowUp.request.id);
    try {
      const response=await base44.functions.invoke('membershipApplication',{action:'admin_email_approved_followup',requestId:approvedFollowUp.request.id});
      if(response.data?.error) throw new Error(response.data.error);
      toast.success('Membership payment request emailed');
      setApprovedFollowUp(null);
    } catch(error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not email membership payment request');
    } finally { setApplicationBusyId(''); }
  };

  const deleteDuplicateRequest = async request => {
    if (!request?.id || !window.confirm(`Delete duplicate approval for ${request.fullName}? This is only allowed when a matching paid membership exists. The paid membership will be kept.`)) return;
    setApplicationBusyId(`delete-${request.id}`);
    try {
      const response=await base44.functions.invoke('membershipApplication',{action:'admin_delete_duplicate_request',requestId:request.id});
      if(response.data?.error)throw new Error(response.data.error);
      toast.success('Duplicate approval deleted; paid membership retained');
      await Promise.all([refetchApplications(),queryClient.invalidateQueries({queryKey:['membership-application-attention-count']})]);
    }catch(error){toast.error(error?.response?.data?.error||error?.message||'Could not delete duplicate')}
    finally{setApplicationBusyId('')}
  };

  const rejectMembershipRequest = async request => {
    if (!request?.id) return;
    const reason = window.prompt(`Reason for declining ${request.fullName || 'this request'} (optional)`, '');
    if (reason === null) return;
    setApplicationBusyId(`reject-${request.id}`);
    try {
      const response = await base44.functions.invoke('membershipApplication', { action: 'admin_reject_request', requestId: request.id, reason });
      if (response.data?.error) throw new Error(response.data.error);
      toast.success('Membership request declined');
      await Promise.all([
        refetchApplications(),
        queryClient.invalidateQueries({ queryKey: ['membership-application-attention-count'] })
      ]);
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || 'Could not decline membership request');
    } finally {
      setApplicationBusyId('');
    }
  };

  const addTraining = async () => {
    if (!training.trainingName.trim()) return toast.error('Enter the training name');
    setSaving(true);
    try {
      const response = await base44.functions.invoke('membershipRecord', { action: 'admin_add_training', personId, ...training });
      if (response.data?.error) throw new Error(response.data.error);
      await refetchDetail();
      setTrainingOpen(false);
      setTraining({ trainingName: '', sportId: '', status: 'completed', completionDate: '', provider: '', levelCategory: '', notes: '' });
      toast.success('Training record added');
    } catch (error) {
      toast.error(error?.message || 'Could not add training');
    } finally {
      setSaving(false);
    }
  };

  const addQualification = async () => {
    if (!qualification.title.trim()) return toast.error('Enter the qualification title');
    setSaving(true);
    try {
      const response = await base44.functions.invoke('membershipRecord', { action: 'admin_add_qualification', personId, ...qualification });
      if (response.data?.error) throw new Error(response.data.error);
      await refetchDetail();
      setQualificationOpen(false);
      setQualification({ title: '', sportId: '', verificationStatus: 'unverified', level: '', governingBody: '', awardDate: '', expiryDate: '', notes: '' });
      toast.success('Qualification added');
    } catch (error) {
      toast.error(error?.message || 'Could not add qualification');
    } finally {
      setSaving(false);
    }
  };

  const activeFields = (meta.fieldCatalog || []).filter(field => visibleFields.includes(field.key));

  const exportExcel = () => {
    const escape = value => String(value ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const table = `<html><head><meta charset="UTF-8"></head><body><table border="1"><tr>${activeFields.map(f => `<th>${escape(f.label)}</th>`).join('')}</tr>${exportRows.map(row => `<tr>${activeFields.map(f => `<td>${escape(cellValue(row, f.key, currency))}</td>`).join('')}</tr>`).join('')}</table></body></html>`;
    const blob = new Blob([table], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${(meta.club?.name || 'RallyHub').replace(/[^a-z0-9]+/gi, '_')}_Membership_${new Date().toISOString().slice(0, 10)}.xls`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    const documentPdf = new jsPDF({ orientation: activeFields.length > 7 ? 'landscape' : 'portrait' });
    documentPdf.setFontSize(16);
    documentPdf.text(meta.club?.name || 'RallyHub', 14, 15);
    documentPdf.setFontSize(11);
    documentPdf.text('Membership Report', 14, 22);
    documentPdf.setFontSize(8);
    documentPdf.text(`Generated ${new Date().toLocaleString()} · ${exportRows.length} records`, 14, 28);
    autoTable(documentPdf, {
      startY: 33,
      head: [activeFields.map(field => field.label)],
      body: exportRows.map(row => activeFields.map(field => String(cellValue(row, field.key, currency) ?? ''))),
      styles: { fontSize: 7, cellPadding: 1.8 },
      headStyles: { fontStyle: 'bold' }
    });
    documentPdf.save(`${(meta.club?.name || 'RallyHub').replace(/[^a-z0-9]+/gi, '_')}_Membership_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const printReport = () => {
    const popup = window.open('', '_blank', 'noopener,noreferrer');
    if (!popup) return toast.error('Allow pop-ups to print the report');
    const logo = meta.club?.logo_url ? `<img src="${meta.club.logo_url}" style="height:56px;max-width:90px;object-fit:contain">` : '';
    popup.document.write(`<!doctype html><html><head><title>Membership Report</title><style>
      body{font-family:Arial,sans-serif;color:#111;padding:24px}header{display:flex;align-items:center;gap:16px;margin-bottom:18px}
      h1{font-size:20px;margin:0}p{margin:3px 0;color:#555;font-size:12px}table{width:100%;border-collapse:collapse;font-size:10px}
      th,td{border:1px solid #ccc;padding:5px;text-align:left;vertical-align:top}th{background:#f3f5f7}
      @page{size:${activeFields.length > 7 ? 'landscape' : 'portrait'};margin:12mm}</style></head><body>
      <header>${logo}<div><h1>${meta.club?.name || 'RallyHub'} · Membership Report</h1><p>Generated ${new Date().toLocaleString()} · ${exportRows.length} records</p></div></header>
      <table><thead><tr>${activeFields.map(f => `<th>${f.label}</th>`).join('')}</tr></thead><tbody>
      ${exportRows.map(row => `<tr>${activeFields.map(f => `<td>${cellValue(row, f.key, currency)}</td>`).join('')}</tr>`).join('')}
      </tbody></table></body></html>`);
    popup.document.close();
    setTimeout(() => popup.print(), 300);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Membership Console"
        description={meta.club?.name ? `${meta.club.name} · canonical membership, sport and payment records` : 'Tenant membership administration'}
      >
        <div className="flex flex-wrap items-center gap-2">
          {gateway ? <Badge variant="outline" className="gap-1.5"><WalletCards className="w-3 h-3" />{label(gateway.provider)} · {label(gateway.status)}</Badge> : null}
          {applicationData.publicUrl ? <a href={applicationData.publicUrl} target="_blank" rel="noreferrer"><Button variant="outline" size="sm"><ExternalLink className="w-3.5 h-3.5 mr-1.5" />Public membership form</Button></a> : null}
          {applicationData.publicUrl ? <Button variant="outline" size="sm" onClick={createMembershipInvite} disabled={applicationBusyId === 'membership-invite'}><Link2 className="w-3.5 h-3.5 mr-1.5" />{applicationBusyId === 'membership-invite' ? 'Creating…' : 'Invite applicant'}</Button> : null}
          <Button variant="outline" size="sm" onClick={() => setMembershipSourceOpen(true)}><Download className="w-3.5 h-3.5 mr-1.5" />Spond Import</Button>
          <a href="/app/communications?scope=tenant&source=membership&template=membership_invitation&returnTo=%2Fapp%2Fmembership&label=Membership"><Button variant="outline" size="sm"><Megaphone className="w-3.5 h-3.5 mr-1.5" />Open in Communications</Button></a>
          <Button variant="outline" size="sm" onClick={openBroadcast}><Megaphone className="w-3.5 h-3.5 mr-1.5" />Legacy broadcast</Button>
          {canManage && <Button variant="outline" size="sm" onClick={() => setFocusedOverride({key:focusKey,value:!applicationsOnly})}>{applicationsOnly ? 'Open member records' : 'Applications only'}</Button>}
          {!applicationsOnly && <Button size="sm" onClick={() => setAddMemberOpen(true)}><Plus className="w-3.5 h-3.5 mr-1.5" />Add member</Button>}
          <Button variant="outline" size="sm" disabled={applicationPaused || applicationsFetching} onClick={async () => {
            autoApplicationRetry.current = false;
            const result = await refetchApplications();
            if (applicationsOnly || !result?.isSuccess || result.data?.paymentLinksDeferred) return;
            void Promise.all([refetchList({cancelRefetch:false}), refetchDashboard({cancelRefetch:false}), retryMeta({cancelRefetch:false})]);
          }}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />Refresh
          </Button>
        </div>
      </PageHeader>

      {!applicationsOnly && metaError && <div role="alert" className="rounded-xl border border-red-500/40 p-4 text-sm"><strong>Membership settings are unavailable.</strong> Retry to restore the full console. <Button size="sm" variant="outline" className="ml-2" onClick={() => retryMeta()}>Retry settings</Button></div>}
      {!applicationsOnly && listError && <div role="alert" className="rounded-xl border border-amber-500/40 p-4 text-sm">Member records could not be loaded. <Button size="sm" variant="outline" className="ml-2" onClick={() => refetchList()}>Retry records</Button></div>}
      {canManage && (
          <section id="membership-applications" className="glass rounded-xl overflow-hidden scroll-mt-24">
            <div className="px-4 py-4 border-b flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div>
                <p className="font-semibold">Membership applications</p>
                <p className="text-xs text-muted-foreground">Public new-member requests wait for club approval before payment. Private admin invitations can be locked to the intended email or mobile/WhatsApp number and are pre-authorised to continue.</p>
              </div>
              {applicationData.publicUrl ? <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={async () => {
                  try { await navigator.clipboard.writeText(applicationData.publicUrl); toast.success('Public approval-required membership link copied'); }
                  catch { window.prompt('Copy public membership form link', applicationData.publicUrl); }
                }}><ClipboardCopy className="w-3.5 h-3.5 mr-1.5" />Copy public form</Button>
                <a href={applicationData.publicUrl} target="_blank" rel="noreferrer"><Button size="sm"><ExternalLink className="w-3.5 h-3.5 mr-1.5" />Open form</Button></a>
              </div> : null}
            </div>

            <div className="p-4">
              {applicationsError && <div role="alert" className="mb-4 rounded-xl border border-amber-500/40 p-3 text-sm">
                {retrySeconds !== null
                  ? applicationPaused ? <>Base44 is busy. Please wait {remainingRetrySeconds || retrySeconds}s before refreshing applications.</>
                    : <>Base44 limited this request. You can retry now.</>
                  : <>Membership applications could not be loaded.</>}
                {loadedApplications && <> Showing the last loaded applications.</>}
                <Button size="sm" variant="outline" className="ml-2" disabled={applicationPaused || applicationsFetching}
                  onClick={() => { autoApplicationRetry.current = false; void refetchApplications(); }}>Retry applications</Button>
              </div>}
              {applicationData.paymentLinksDeferred && <p role="status" className="mb-4 text-sm text-muted-foreground">Applications are available. Some payment links could not load; refresh to try those again.</p>}
              {canManage&&applicationData.config?.club?.name?.trim().toLowerCase()==='clare pickleball'&&<div className="mb-5 rounded-xl border border-border p-4 space-y-3">
                <h3 className="font-bold">New member — venue host notifications</h3>
                <p className="text-xs text-muted-foreground">Set the email addresses for the venue hosts. Two different hosts are required for Ennistymon (7 p.m. and 8 p.m.). Notifications go only after activation; unconfigured venues are flagged instead of sending to an assumed address.</p>
                {!venueHostsOpen ? <Button size="sm" variant="outline" className="mt-2" onClick={()=>setVenueHostsOpen(true)}>Show venue-host settings</Button> : <>
                  {venueHostsFetching && <p role="status">Loading venue-host settings…</p>}
                  {venueHostsError && <p role="alert">Venue-host settings unavailable. <Button size="sm" variant="outline" disabled={venueHostsFetching} onClick={()=>retryVenueHosts()}>Retry venue-host settings</Button></p>}
                  {venueHostsReady && <div className="grid gap-3 sm:grid-cols-2">{['ennistymon','shannon','corofin','clarecastle'].map(venue=>{
                  const saved=(venueHostConfig.venues||[]).find(row=>row.venue_key===venue);
                  return <div key={venue} className="space-y-2"><Label>{label(venue)} host email{venue==='ennistymon'?'s (both sessions)':''}</Label><Input aria-label={label(venue)+' host emails'} placeholder={venue==='ennistymon'?'host7@example.ie, host8@example.ie':'host@example.ie'} value={venueHostDrafts[venue]??(saved?.host_emails||[]).join(', ')} onChange={e=>setVenueHostDrafts(x=>({...x,[venue]:e.target.value}))}/><Button size="sm" variant="outline" disabled={!!venueHostBusy||venueHostsFetching} onClick={()=>saveVenueHosts(venue)}>Save {label(venue)} hosts</Button></div>
                })}</div>}
                </>}
              </div>}
              {loadedApplications && <>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5 mb-4">
                <div className="rounded-lg border bg-background/40 p-3"><p className="text-[10px] uppercase text-muted-foreground">Applications</p><p className="mt-1 text-xl font-black">{applicationData.counts?.total || 0}</p></div>
                <div className="rounded-lg border bg-background/40 p-3"><p className="text-[10px] uppercase text-muted-foreground">Awaiting approval</p><p className="mt-1 text-xl font-black text-blue-600">{applicationData.counts?.awaitingApproval || 0}</p></div>
                <div className="rounded-lg border bg-background/40 p-3"><p className="text-[10px] uppercase text-muted-foreground">Awaiting payment</p><p className="mt-1 text-xl font-black text-amber-600">{applicationData.counts?.awaitingPayment || 0}</p></div>
                <div className="rounded-lg border bg-background/40 p-3"><p className="text-[10px] uppercase text-muted-foreground">Paid</p><p className="mt-1 text-xl font-black text-green-600">{applicationData.counts?.paid || 0}</p></div>
                <div className="rounded-lg border bg-background/40 p-3"><p className="text-[10px] uppercase text-muted-foreground">New</p><p className="mt-1 text-xl font-black">{applicationData.counts?.newMembers || 0}</p></div>
                <div className="rounded-lg border bg-background/40 p-3"><p className="text-[10px] uppercase text-muted-foreground">Renewals</p><p className="mt-1 text-xl font-black">{applicationData.counts?.renewals || 0}</p></div>
              </div>

              <Dialog open={!!editApplicant} onOpenChange={open=>{if(!open&&!applicationBusyId)setEditApplicant(null)}}>
                <DialogContent className="sm:max-w-lg">
                  <DialogHeader><DialogTitle>Edit applicant — {editApplicant?.fullName||''}</DialogTitle><DialogDescription>Correct applicant details. Changing contact details revokes the previous invitation; send a fresh link after saving.</DialogDescription></DialogHeader>
                  <div className="grid gap-3">{[['fullName','Full name'],['email','Email address'],['mobile','Mobile number']].map(([key,title])=><label key={key} className="space-y-1"><span className="text-sm font-medium">{title}</span><Input type={key==='email'?'email':'text'} value={editApplicantForm[key]||''} onChange={e=>setEditApplicantForm(previous=>({...previous,[key]:e.target.value}))}/></label>)}</div>
                  <DialogFooter><Button variant="outline" disabled={!!applicationBusyId} onClick={()=>setEditApplicant(null)}>Cancel</Button><Button disabled={!!applicationBusyId} onClick={saveApplicantEditor}>Save changes</Button></DialogFooter>
                </DialogContent>
              </Dialog>
              </>}
              {(applicationData.pendingApprovals || []).length > 0 ? <div className="mb-5 space-y-2">
                <div className="flex items-center justify-between gap-3"><div><p className="text-sm font-bold">Awaiting club approval</p><p className="text-xs text-muted-foreground">No payment has been taken. Approving creates a private link bound to that applicant’s email and mobile number where available.</p></div><Badge variant="outline">{applicationData.pendingApprovals.length}</Badge></div>
                {(applicationData.pendingApprovals || []).map(request => {
                  const approvalBusy = applicationBusyId === `approval-${request.id}` || applicationBusyId === `reject-${request.id}`;
                  return <div key={request.id} className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-3 sm:p-4">
                    <div className="flex flex-col xl:flex-row xl:items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{request.fullName}</p><Badge variant="outline">Awaiting approval</Badge></div>
                        <p className="mt-1 text-xs text-muted-foreground break-words">{request.email}{request.mobile ? ` · ${request.mobile}` : ''}{request.primaryVenue ? ` · Joining: ${request.primaryVenue}` : ''}</p>
                        <p className="mt-1 text-[11px] text-muted-foreground">Submitted {request.submittedAt ? new Date(request.submittedAt).toLocaleString('en-IE') : 'recently'} · No payment taken</p>
                      </div>
                      <div className="flex flex-wrap gap-2 xl:justify-end">
                        <Button size="sm" onClick={() => approveMembershipRequest(request)} disabled={approvalBusy}><CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />Approve & create private link</Button>
                        <Button size="sm" variant="outline" onClick={()=>openApplicantEditor(request)} disabled={approvalBusy}>Edit details</Button><Button size="sm" variant="destructive" onClick={() => deleteDuplicateRequest(request)} disabled={!!applicationBusyId}>Delete duplicate</Button><Button size="sm" variant="outline" onClick={() => rejectMembershipRequest(request)} disabled={approvalBusy}><X className="w-3.5 h-3.5 mr-1.5" />Decline</Button>
                      </div>
                    </div>
                  </div>;
                })}
              </div> : null}

              {(applicationData.approvedInvitations||[]).length>0&&<div className="mb-5 space-y-2">
                <div className="flex items-center justify-between"><p className="text-sm font-bold">Approved — awaiting membership completion</p><Badge variant="outline">{applicationData.approvedInvitations.length}</Badge></div>
                {(applicationData.approvedInvitations||[]).map(request=><div key={request.id} className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2"><strong>{request.fullName}</strong><Badge variant="outline">Approved · membership not completed</Badge></div>
                  <p className="mt-1 text-xs text-muted-foreground">{request.email}{request.mobile?' · '+request.mobile:''}{request.primaryVenue?' · Joining: '+request.primaryVenue:''}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Approved {request.approvedAt?new Date(request.approvedAt).toLocaleString('en-IE'):'—'} · Membership application not completed; payment not recorded</p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    <Button size="sm" variant="outline" disabled={!!applicationBusyId} onClick={()=>openApplicantEditor(request)}>Edit details</Button><Button size="sm" variant="destructive" disabled={!!applicationBusyId} onClick={()=>deleteDuplicateRequest(request)}>Delete duplicate</Button><Button size="sm" variant="outline" disabled={!!applicationBusyId} onClick={()=>resendApprovedInvite(request)}>Resend private link</Button><Button size="sm" variant="outline" disabled={!!applicationBusyId} onClick={()=>prepareApprovedFollowUp(request)}>
                      <MessageCircle className="w-3.5 h-3.5 mr-1.5"/> {applicationBusyId==='followup-'+request.id?'Preparing…':'Create payment link / WhatsApp'}
                    </Button>
                  </div>
                </div>)}
              </div>}
              {!loadedApplications && applicationsError ? null : !loadedApplications ? <p role="status" className="py-6 text-center text-sm text-muted-foreground">Loading applications…</p> :
                !(applicationData.applications || []).length ? <p className="py-6 text-center text-sm text-muted-foreground">{(applicationData.pendingApprovals || []).length ? 'No approved applications have reached payment yet.' : 'No membership applications have been submitted through RallyHub yet.'}</p> :
                <div className="space-y-2">
                  {(applicationData.applications || []).map(application => {
                    const status = String(application.paymentStatus || '').toLowerCase();
                    const waiting = ['pending','not_started','failed','unpaid','awaiting_payment','payment_pending'].includes(status);
                    const paid = status === 'paid';
                    const noResponse = application.followUpStatus === 'no_response';
                    const paymentFailed = status === 'failed';
                    const busy = applicationBusyId === application.id;
                    return <div key={application.id} className="rounded-xl border bg-background/35 p-3 sm:p-4">
                      <div className="flex flex-col xl:flex-row xl:items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold">{application.fullName}</p>
                            <Badge variant="outline">{application.applicationType === 'renewal' ? 'Renewal' : 'New member'}</Badge>
                            <Badge variant={paid ? 'default' : 'outline'}>{paymentFailed ? 'Payment failed — action needed' : status === 'not_required' ? 'No payment required' : label(application.paymentStatus)}</Badge>
                            {application.followUpStatus && application.followUpStatus !== 'none' ? <Badge variant="outline">{label(application.followUpStatus)}</Badge> : null}
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground break-words">{application.email} · {application.mobile || 'No mobile'} · {application.primaryVenue ? `Joining: ${application.primaryVenue} · ` : ''}Ref {application.confirmationCode}{application.primaryVenue&&application.paymentStatus==='paid'?` · Host notification: ${application.hostNotificationStatus||'not_started'}`:''}</p>
                          <p className="mt-1 text-[11px] text-muted-foreground">{application.submittedAt ? new Date(application.submittedAt).toLocaleString() : ''}{application.reminderCount ? ` · ${application.reminderCount} reminder${application.reminderCount === 1 ? '' : 's'} sent` : ''}</p>
                        </div>
                        <div className="flex flex-wrap gap-2 xl:justify-end">
                          {waiting && application.paymentUrl ? <Button size="sm" variant="outline" onClick={() => copyApplicationPaymentLink(application)} disabled={busy}><ClipboardCopy className="w-3.5 h-3.5 mr-1.5" />Payment link</Button> : null}
                          {waiting ? <Button size="sm" variant="outline" onClick={() => previewApplicationReminder(application)} disabled={busy}><FileText className="w-3.5 h-3.5 mr-1.5" />Preview</Button> : null}
                          {waiting && !noResponse ? <Button size="sm" variant="outline" onClick={() => runApplicationAction(application,'admin_send_reminder','email')} disabled={busy}><Mail className="w-3.5 h-3.5 mr-1.5" />Send email</Button> : null}
                          {waiting && !noResponse ? <Button size="sm" variant="outline" onClick={() => previewApplicationReminder(application,'whatsapp')} disabled={busy}><MessageCircle className="w-3.5 h-3.5 mr-1.5" />WhatsApp</Button> : null}
                          {waiting ? <Button size="sm" variant="outline" onClick={() => runApplicationAction(application,'admin_verify_payment')} disabled={busy}><RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${busy ? 'animate-spin' : ''}`} />Verify</Button> : null}
                          {paid&&application.applicationType==='new'&&application.primaryVenue&&application.hostNotificationStatus!=='sent'?<Button size="sm" variant="outline" disabled={busy} onClick={async()=>{try{const r=await base44.functions.invoke('membershipApplication',{action:'admin_retry_host_notification',applicationId:application.id});if(r.data?.error)throw new Error(r.data.error);toast.info('Host notification: '+(r.data?.status||'unknown'));queryClient.invalidateQueries({queryKey:['membership-applications']});}catch(e){toast.error(e?.response?.data?.error||e.message)}}}>Retry host notice</Button>:null}
                          {paid ? <Button size="sm" variant="outline" onClick={() => runApplicationAction(application,'admin_resend_confirmation')} disabled={busy}><Mail className="w-3.5 h-3.5 mr-1.5" />Resend confirmation</Button> : null}
                          {waiting && application.followUpStatus !== 'no_response' ? <Button size="sm" variant="ghost" onClick={() => runApplicationAction(application,'admin_mark_no_response')} disabled={busy}>No response</Button> : null}
                        </div>
                      </div>
                    </div>;
                  })}
                </div>}
            </div>
          </section>
      )}
      {applicationsOnly ? null : metaLoading || !loadMemberPanels && !meta.club ? (
        <div className="glass rounded-xl p-8 text-center text-sm text-muted-foreground">{applicationData.paymentLinksDeferred || retryAt ? 'Member records will load after the applications refresh succeeds.' : 'Loading membership console…'}</div>
      ) : (
        <>
          {listLoading && <p role="status" className="text-xs text-muted-foreground">Member records are loading; membership approvals remain available.</p>}
          <section className="glass rounded-xl p-4 sm:p-5 border-l-4 border-l-green-500">
            <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2"><Megaphone className="w-5 h-5 text-green-500" /><h2 className="font-bold">Broadcast Centre</h2><Badge variant="outline">RallyHub + WhatsApp</Badge></div>
                <p className="mt-1 text-sm text-muted-foreground">Write once, publish inside RallyHub, send push alerts, then hand the same message to the correct Clare Pickleball WhatsApp group.</p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-secondary px-2.5 py-1">{broadcastData.audience?.eligibleMemberCount || 0} active members</span>
                  <span className="rounded-full bg-secondary px-2.5 py-1">{broadcastData.audience?.linkedTargetCount || 0} linked to RallyHub</span>
                  <span className="rounded-full bg-secondary px-2.5 py-1">Default WhatsApp: {(broadcastData.groups || []).find(group => group.isDefault)?.name || 'Clare Pickleball Members'}</span>
                </div>
              </div>
              <Button onClick={openBroadcast} className="shrink-0"><Send className="w-4 h-4 mr-1.5" />New broadcast</Button>
            </div>
            {(broadcastData.broadcasts || []).length > 0 && (
              <div className="mt-4 border-t border-border pt-3 space-y-2">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Recent broadcasts</p>
                {(broadcastData.broadcasts || []).slice(0, 3).map(item => (
                  <div key={item.id} className="rounded-lg border border-border bg-background/35 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">{item.title}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">{item.audienceLabel || 'Members'} · Push {item.pushSent}/{item.pushSubscriptionCount} · WhatsApp {item.whatsappGroupName || 'not selected'}</p>
                    </div>
                    <Badge variant={item.whatsappStatus === 'posted' ? 'default' : 'outline'} className="self-start sm:self-auto">{item.whatsappStatus === 'posted' ? 'WhatsApp posted' : item.whatsappStatus === 'pending' ? 'WhatsApp pending' : 'In-app only'}</Badge>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="glass rounded-xl p-4 sm:p-5 border-l-4 border-l-primary">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="flex items-center gap-2"><Users className="w-5 h-5 text-primary" /><h2 className="font-bold">Waiting list</h2><Badge variant="outline">Separate from membership</Badge></div>
                {!waitingSummaryOpen ? <Button size="sm" variant="outline" className="mt-2" onClick={()=>setWaitingSummaryOpen(true)}>Show waiting-list summary</Button> : <>
                  {waitingSummaryFetching && <p role="status" className="mt-1 text-sm text-muted-foreground">Loading waiting-list summary…</p>}
                  {waitingSummaryError && <p role="alert" className="mt-1 text-sm">Waiting-list summary unavailable. <Button size="sm" variant="outline" disabled={waitingSummaryFetching} onClick={()=>retryWaitingSummary()}>Retry waiting-list summary</Button></p>}
                  {waitingListData?.counts && <p className="mt-1 text-sm text-muted-foreground">{waitingListData.counts.active || 0} active prospects · {waitingListData.counts.targetExperience || 0} with recorded target-sport experience · {waitingListData.counts.priority || 0} manually flagged</p>}
                </>}
                <p className="mt-1 text-xs text-muted-foreground">Waiting-list records never count towards member totals or grant member access.</p>
              </div>
              <a href="/app/waiting-list"><Button variant="outline">Open waiting list</Button></a>
            </div>
          </section>



          <section className="glass rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-bold text-base sm:text-lg">Membership dashboard</h2>
                  {listData.renewal?.currentSeason ? <Badge variant="outline">{listData.renewal.currentSeason}</Badge> : null}
                  {listData.renewal?.targetSeason ? <Badge variant="outline">Next · {listData.renewal.targetSeason}</Badge> : null}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">Current membership, payment position and renewal progress in one place.</p>
              </div>
              {listData.renewal?.opensOn ? <div className="text-xs text-muted-foreground lg:text-right">
                <div><strong className="text-foreground">Renewal opens:</strong> {dateLabel(listData.renewal.opensOn)}</div>
                <div><strong className="text-foreground">Payment due:</strong> {dateLabel(listData.renewal.dueOn)}</div>
                {listData.renewal.periodEnd ? <div><strong className="text-foreground">Current year ends:</strong> {dateLabel(listData.renewal.periodEnd)}</div> : null}
              </div> : null}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5 sm:gap-3">
              <StatCard title="Current members" value={dashboardData.counts?.currentMembers ?? listData.counts?.currentMembers ?? listData.counts?.active ?? 0} icon={Users} note={dashboardData.currentSeason || listData.renewal?.currentSeason || 'Current season'} onClick={() => applyQuickFilter('active')} active={filters.membershipStatus === 'paid_active'} />
              <StatCard title="Paid" value={dashboardData.counts?.currentPaid ?? listData.counts?.currentPaid ?? 0} icon={CheckCircle2} note="Current season" onClick={() => setFilters({ ...EMPTY_FILTERS, paymentStatus: 'paid' })} active={filters.paymentStatus === 'paid'} />
              <StatCard title="Complimentary" value={dashboardData.counts?.complimentary ?? listData.counts?.complimentary ?? 0} icon={ShieldCheck} note="No payment required" onClick={() => setFilters({ ...EMPTY_FILTERS, paymentStatus: 'not_required' })} active={filters.paymentStatus === 'not_required'} />
              <StatCard title="Payment due" value={dashboardData.counts?.unpaid ?? listData.counts?.unpaid ?? 0} icon={WalletCards} note="Current season" onClick={() => applyQuickFilter('unpaid')} active={filters.membershipStatus === 'pending_payment'} />
              <StatCard
                title={listData.renewal?.windowStatus === 'upcoming' ? 'Renewal opens' : 'Renewed'}
                value={listData.renewal?.windowStatus === 'upcoming' ? dateLabel(listData.renewal?.opensOn).replace(/\s\d{4}$/,'') : (listData.renewal?.renewed ?? 0)}
                icon={RefreshCw}
                note={listData.renewal?.windowStatus === 'upcoming' ? ('Tracking ' + (listData.renewal?.targetSeason || 'next season') + ' from this date') : (listData.renewal?.targetSeason || 'Next season')}
                onClick={() => listData.renewal?.windowStatus === 'upcoming' ? undefined : applyQuickFilter('renewed')}
                disabled={listData.renewal?.windowStatus === 'upcoming'}
                active={filters.renewal === 'renewed'}
              />
              <StatCard
                title="Renewal payment due"
                value={listData.renewal?.windowStatus === 'upcoming' ? '—' : (listData.renewal?.awaitingPayment ?? 0)}
                icon={WalletCards}
                note={listData.renewal?.windowStatus === 'upcoming' ? 'Starts when renewals open' : 'Renewal started, not paid'}
                onClick={() => applyQuickFilter('renewal-payment')}
                disabled={listData.renewal?.windowStatus === 'upcoming'}
                active={filters.renewal === 'awaiting_payment'}
              />
              <StatCard
                title={listData.renewal?.windowStatus === 'closed' ? 'Renewal overdue' : 'Not renewed'}
                value={listData.renewal?.windowStatus === 'upcoming' ? '—' : (listData.renewal?.notRenewed ?? 0)}
                icon={AlertTriangle}
                note={listData.renewal?.windowStatus === 'upcoming' ? ('Not due until ' + dateLabel(listData.renewal?.opensOn)) : ('Eligible · ' + (listData.renewal?.eligible ?? 0))}
                onClick={() => applyQuickFilter('not-renewed')}
                disabled={listData.renewal?.windowStatus === 'upcoming'}
                active={['not_renewed','overdue'].includes(filters.renewal)}
              />
              <StatCard title="Profile issues" value={listData.counts?.incomplete ?? 0} icon={AlertTriangle} note={(listData.counts?.linked ?? 0) + ' RallyHub accounts linked'} onClick={() => applyQuickFilter('issues')} active={filters.quality === 'issues'} />
            </div>
          </section>

          <div className="glass rounded-xl p-4 space-y-3">
            <div className="flex flex-col xl:flex-row xl:items-center gap-3">
              <div className="relative w-full min-w-0 flex-1 sm:min-w-[240px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input type="search" aria-label="Search membership records" className="pl-9 min-h-11 touch-manipulation" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, email, mobile, membership ID or rating ID…" />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <Select value={filters.membershipStatus} onValueChange={value => setFilters(f => ({ ...f, membershipStatus: value }))}>
                  <SelectTrigger className="w-full min-w-0 sm:w-[170px]"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">All membership</SelectItem>{(meta.membershipStatuses || []).map(value => <SelectItem key={value} value={value}>{label(value)}</SelectItem>)}</SelectContent>
                </Select>
                <Select value={filters.paymentStatus} onValueChange={value => setFilters(f => ({ ...f, paymentStatus: value }))}>
                  <SelectTrigger className="w-full min-w-0 sm:w-[150px]"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">All payments</SelectItem>{(meta.paymentStatuses || []).map(value => <SelectItem key={value} value={value}>{label(value)}</SelectItem>)}</SelectContent>
                </Select>
                <Select value={filters.sport} onValueChange={value => setFilters(f => ({ ...f, sport: value }))}>
                  <SelectTrigger className="w-full min-w-0 sm:w-[150px]"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">All sports</SelectItem>{(meta.sports || []).map(sport => <SelectItem key={sport.id} value={String(sport.id)}>{sport.name}</SelectItem>)}</SelectContent>
                </Select>
                <Select value={filters.ageBand} onValueChange={value => setFilters(f => ({ ...f, ageBand: value }))}>
                  <SelectTrigger className="w-full min-w-0 sm:w-[165px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All ages</SelectItem>
                    <SelectItem value="18_plus">18+ · ages 18–49</SelectItem>
                    <SelectItem value="50_plus">50+ · ages 50–64</SelectItem>
                    <SelectItem value="65_plus">65+ · ages 65+</SelectItem>
                  </SelectContent>
                </Select>
                <Popover>
                  <PopoverTrigger asChild><Button variant="outline"><Filter className="w-4 h-4 mr-1.5" />Filter field</Button></PopoverTrigger>
                  <PopoverContent align="end" className="w-80 space-y-3">
                    <div>
                      <Label>Field</Label>
                      <Select value={filters.field} onValueChange={value => setFilters(f => ({ ...f, field: value, fieldValue: '', dateFrom: '', dateTo: '' }))}>
                        <SelectTrigger className="mt-1"><SelectValue placeholder="Choose a field" /></SelectTrigger>
                        <SelectContent><SelectItem value="all">Any field</SelectItem>{(meta.fieldCatalog || []).map(field => <SelectItem key={field.key} value={field.key}>{field.label}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    {filters.field !== 'all' && (() => {
                      const field = (meta.fieldCatalog || []).find(item => item.key === filters.field);
                      if (field?.filterType === 'date') return <div className="grid grid-cols-2 gap-2"><div><Label>From</Label><Input type="date" className="mt-1" value={filters.dateFrom} onChange={e => setFilters(f => ({ ...f, dateFrom: e.target.value }))} /></div><div><Label>To</Label><Input type="date" className="mt-1" value={filters.dateTo} onChange={e => setFilters(f => ({ ...f, dateTo: e.target.value }))} /></div></div>;
                      return <div><Label>{field?.filterType === 'number' ? 'Exact value' : 'Contains'}</Label><Input type={field?.filterType === 'number' ? 'number' : 'text'} className="mt-1" value={filters.fieldValue} onChange={e => setFilters(f => ({ ...f, fieldValue: e.target.value }))} placeholder={`Filter by ${field?.label || 'field'}…`} /></div>;
                    })()}
                  </PopoverContent>
                </Popover>
                <Popover>
                  <PopoverTrigger asChild><Button variant="outline"><Filter className="w-4 h-4 mr-1.5" />More</Button></PopoverTrigger>
                  <PopoverContent align="end" className="w-72 space-y-3">
                    <div><Label>RallyHub account</Label><Select value={filters.account} onValueChange={value => setFilters(f => ({ ...f, account: value }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All</SelectItem><SelectItem value="linked">Linked</SelectItem><SelectItem value="unlinked">Not linked</SelectItem></SelectContent></Select></div>
                    <div><Label>Data quality</Label><Select value={filters.quality} onValueChange={value => setFilters(f => ({ ...f, quality: value }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All</SelectItem><SelectItem value="complete">Complete</SelectItem><SelectItem value="issues">Needs attention</SelectItem><SelectItem value="duplicates">Duplicate review</SelectItem></SelectContent></Select></div>
                    <div><Label>Renewal</Label><Select value={filters.renewal} onValueChange={value => setFilters(f => ({ ...f, renewal: value }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All</SelectItem><SelectItem value="renewed">Renewed</SelectItem><SelectItem value="awaiting_payment">Awaiting renewal payment</SelectItem><SelectItem value="not_renewed">Not renewed</SelectItem><SelectItem value="overdue">Renewal overdue</SelectItem><SelectItem value="not_open">Renewal not open yet</SelectItem></SelectContent></Select></div>
                    <Button variant="outline" className="w-full" onClick={() => { setFilters(EMPTY_FILTERS); setSearch(''); }}><X className="w-3.5 h-3.5 mr-1.5" />Clear filters</Button>
                  </PopoverContent>
                </Popover>
                <Popover>
                  <PopoverTrigger asChild><Button variant="outline"><Columns3 className="w-4 h-4 mr-1.5" />Columns</Button></PopoverTrigger>
                  <PopoverContent align="end" className="w-80 max-h-[420px] overflow-y-auto">
                    <p className="text-xs font-semibold mb-2">Visible fields</p>
                    <div className="space-y-1.5">
                      {(meta.fieldCatalog || []).map(field => (
                        <label key={field.key} className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-secondary cursor-pointer">
                          <Checkbox checked={visibleFields.includes(field.key)} onCheckedChange={checked => setVisibleFields(previous => checked ? [...new Set([...previous, field.key])] : previous.filter(key => key !== field.key))} />
                          <span className="text-xs flex-1">{field.label}</span>
                          {field.sensitive ? <span className="text-[9px] text-amber-600">Sensitive</span> : null}
                        </label>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <Select value={sortField} onValueChange={setSortField}><SelectTrigger className="w-[170px] h-9"><SelectValue /></SelectTrigger><SelectContent>{(meta.fieldCatalog || []).map(field => <SelectItem key={field.key} value={field.key}>Sort: {field.label}</SelectItem>)}</SelectContent></Select>
                <Button variant="outline" size="sm" onClick={() => setSortDirection(direction => direction === 'asc' ? 'desc' : 'asc')}>{sortDirection === 'asc' ? 'Ascending' : 'Descending'}</Button>
                {(meta.savedViews || []).length ? (
                  <Select onValueChange={id => { const view = meta.savedViews.find(item => String(item.id) === id); if (view) applySavedView(view); }}>
                    <SelectTrigger className="w-[180px] h-9"><SelectValue placeholder="Saved views" /></SelectTrigger>
                    <SelectContent>{meta.savedViews.map(view => <SelectItem key={view.id} value={String(view.id)}>{view.name}{view.is_default ? ' · default' : ''}</SelectItem>)}</SelectContent>
                  </Select>
                ) : null}
                <Button variant="outline" size="sm" onClick={saveView}><Save className="w-3.5 h-3.5 mr-1.5" />Save view</Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={exportExcel}><Download className="w-3.5 h-3.5 mr-1.5" />Excel</Button>
                <Button variant="outline" size="sm" onClick={exportPdf}><FileText className="w-3.5 h-3.5 mr-1.5" />PDF</Button>
                <Button variant="outline" size="sm" onClick={printReport}><Printer className="w-3.5 h-3.5 mr-1.5" />Print</Button>
              </div>
            </div>
          </div>

          <section className="glass rounded-xl p-4 space-y-3">
            <h2 className="font-semibold">Saved membership lists</h2>
            <p className="text-xs text-muted-foreground">Use the existing filters and tick boxes. Lists are shared with Communications Centre; no messages are sent when saving.</p>
            {!savedListsOpen ? <Button size="sm" variant="outline" onClick={()=>setSavedListsOpen(true)}>Open saved membership lists</Button> : <>
            {!savedListsReady && !savedListsError && <p role="status">Loading saved membership lists…</p>}
            {savedListsError&&<p role="alert">Could not load saved lists. Saving is disabled. <Button size="sm" variant="outline" onClick={()=>reloadSavedLists()}>Retry saved lists</Button></p>}
            <div className="flex flex-wrap gap-2">
              <select aria-label="Open saved list" value={savedListId} onChange={e=>openSavedList(e.target.value)} className="border rounded p-2"><option value="">Open saved list</option>{savedLists.map(a=><option key={a.id} value={a.id}>{a.name} ({a.recipient_count})</option>)}</select>
              <select aria-label="Exclude saved list" value={excludeListId} onChange={e=>changeExclusion(e.target.value)} className="border rounded p-2"><option value="">Exclude no list</option>{savedLists.map(a=><option key={a.id} value={a.id}>{a.name} ({a.recipient_count})</option>)}</select>
              <Button variant="outline" onClick={()=>{setSavedListId('');setSavedListName('');setSelected(new Set());}}>New selection</Button>
              <Button variant="outline" onClick={()=>setSelected(new Set())}>Clear selection</Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Input aria-label="Saved list name" placeholder="Name your list" value={savedListName} onChange={e=>setSavedListName(e.target.value)} className="max-w-sm"/>
              <Button disabled={listBusy||!savedListsReady||!selected.size} onClick={()=>persistList('new')}>Save as new list</Button>
              <Button variant="outline" disabled={listBusy||!savedListsReady||!savedListId} onClick={()=>persistList('replace')}>Update / rename list</Button>
              <Button variant="outline" disabled={listBusy||!savedListsReady||!savedListId} onClick={()=>persistList('add')}>Add to opened list</Button>
            </div>
            <p className="text-sm">{rows.length} matching filters · {selected.size} selected · {excluded.size} excluded by list</p>
            </>}
          </section>
          <div className="glass rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div><p className="font-semibold">Membership records</p><p className="text-xs text-muted-foreground">{rows.length} shown · {selected.size ? `${selected.size} selected` : 'exports use current filtered view'}</p></div>
              {primarySport ? <p className="text-xs text-muted-foreground">Primary sport: <strong className="text-foreground">{primarySport.name}</strong></p> : null}
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow>
                  <TableHead className="w-10"><Checkbox checked={rows.length > 0 && rows.every(row=>selected.has(row.person_id))} onCheckedChange={toggleAll} /></TableHead>
                  <TableHead className="sm:hidden">Member / status</TableHead>
                  {activeFields.map(field => <TableHead key={field.key} className="whitespace-nowrap">{field.label}</TableHead>)}
                  <TableHead className="text-right">Open</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {!rows.length ? <TableRow><TableCell colSpan={activeFields.length + 3} className="text-center py-10 text-muted-foreground">No membership records match this view.</TableCell></TableRow> :
                    rows.map(row => (
                      <TableRow key={row.person_id} className="hover:bg-secondary/40">
                        <TableCell><Checkbox checked={selected.has(row.person_id)} onCheckedChange={() => toggleSelected(row.person_id)} /></TableCell>
                        <TableCell className="sm:hidden min-w-[170px]">
                          <button type="button" className="block text-left font-semibold text-primary hover:underline break-words" onClick={() => openMember(row)}>{row.full_name || 'Name unavailable'}</button>
                          <div className="mt-1 flex flex-wrap gap-1"><Badge variant="outline">{label(row.membership_status || 'unknown')}</Badge><Badge variant="outline">{label(row.payment_status || 'unknown')}</Badge></div>
                        </TableCell>
                        {activeFields.map(field => (
                          <TableCell key={field.key} className={field.key === 'full_name' ? 'font-semibold whitespace-nowrap' : 'text-xs whitespace-nowrap'}>
                            {field.key === 'full_name' ? <button type="button" className="text-left text-primary hover:underline min-h-10 touch-manipulation" onClick={() => openMember(row)}>{cellValue(row, field.key, currency)}</button> :
                              field.key === 'membership_status' ? <Badge variant="outline">{label(row.membership_status)}</Badge> :
                              field.key === 'payment_status' ? <Badge variant="outline">{label(row.payment_status)}</Badge> :
                              field.key === 'linked' ? (row.linked ? <Badge className="bg-primary/15 text-primary">Linked</Badge> : <Badge variant="outline">Not linked</Badge>) :
                              field.key === 'quality_count' ? (row.quality_count ? <Badge className="bg-amber-500/15 text-amber-700">{row.quality_count} issue{row.quality_count === 1 ? '' : 's'}</Badge> : <Badge variant="outline" className="text-green-700">Complete</Badge>) :
                              cellValue(row, field.key, currency)}
                          </TableCell>
                        ))}
                        <TableCell className="text-right"><Button type="button" size="sm" variant="outline" className="min-h-10 touch-manipulation" onClick={() => openMember(row)}>View</Button></TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </>
      )}

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent side="right" className="w-full sm:max-w-3xl overflow-y-auto">
          <SheetHeader><SheetTitle>{detail?.person?.full_name || 'Member record'}</SheetTitle><SheetDescription>{detail?.membership?.member_id || 'No membership ID'} · {meta.club?.name || 'Club membership'}</SheetDescription></SheetHeader>
          {detailLoading ? <p className="mt-6 text-sm text-muted-foreground">Loading complete record…</p> : detailError ? <div className="mt-6 space-y-3" role="alert"><p className="text-sm text-destructive">{detailError.message || "Could not load member record"}</p><Button variant="outline" onClick={() => refetchDetail()}>Retry loading</Button></div> : detail ? (
            <div className="mt-5 space-y-4">
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">{label(detail.membership?.membership_status)}</Badge>
                <Badge variant="outline">{label(detail.membership?.payment_status)}</Badge>
                {(detail.person?.linked_user_id || detail.player?.user_id) ? <Badge className="bg-primary/15 text-primary"><Link2 className="w-3 h-3 mr-1" />RallyHub linked</Badge> : <Badge variant="outline">Not linked</Badge>}
                <div className="ml-auto flex flex-wrap gap-2">
                  {!(detail.person?.linked_user_id || detail.player?.user_id) ? <Button size="sm" variant="outline" disabled={saving} onClick={connectAccount}><Link2 className="w-3.5 h-3.5 mr-1.5" />Link RallyHub account</Button> : null}
                  {(detail.person?.linked_user_id || detail.player?.user_id) && canManage ? <Button size="sm" variant="outline" disabled={saving} onClick={activateLinkedClubAccess}><UserCheck className="w-3.5 h-3.5 mr-1.5" />Verify / activate Club access</Button> : null}
                  <Button size="sm" onClick={() => setEditOpen(true)}><Pencil className="w-3.5 h-3.5 mr-1.5" />Edit record</Button>
                </div>
              </div>

              <Tabs defaultValue="profile">
                <TabsList className="flex flex-wrap h-auto gap-1 justify-start">
                  <TabsTrigger value="profile">Profile</TabsTrigger>
                  <TabsTrigger value="membership">Membership</TabsTrigger>
                  <TabsTrigger value="sports">Sports</TabsTrigger>
                  <TabsTrigger value="payments">Payments</TabsTrigger>
                  <TabsTrigger value="training">Training</TabsTrigger>
                  <TabsTrigger value="qualifications">Qualifications</TabsTrigger>
                  <TabsTrigger value="consents">Consents</TabsTrigger>
                  <TabsTrigger value="history">Competition</TabsTrigger>
                </TabsList>

                <TabsContent value="profile" className="pt-4"><div className="grid sm:grid-cols-2 gap-4">
                  <Info title="Email" value={detail.person?.primary_email} /><Info title="Mobile" value={detail.person?.mobile} />
                  <Info title="Date of birth" value={detail.person?.date_of_birth} sensitive /><Info title="Age / group" value={detail.person?.age != null ? `${detail.person.age} · ${detail.person.age_group || ''}` : null} sensitive />
                  <Info title="Address" value={detail.person?.full_postal_address || [detail.person?.address_line1, detail.person?.address_line2, detail.person?.town_city, detail.person?.county_region].filter(Boolean).join(', ')} />
                  <Info title="Postcode / Eircode" value={detail.person?.postal_code} />
                  <Info title="Emergency contact" value={[detail.person?.emergency_contact_name || detail.person?.emergency_contact_raw, detail.person?.emergency_contact_relationship].filter(Boolean).join(' · ')} sensitive />
                  <Info title="Emergency mobile" value={detail.person?.emergency_mobile} sensitive />
                </div></TabsContent>

                <TabsContent value="membership" className="pt-4"><div className="grid sm:grid-cols-2 gap-4">
                  <Info title="Membership ID" value={detail.membership?.member_id} /><Info title="Season" value={detail.membership?.membership_season} />
                  <Info title="Type" value={detail.membership?.membership_type} /><Info title="Status" value={label(detail.membership?.membership_status)} />
                  <Info title="Relationship" value={label(detail.membership?.relationship_type)} /><Info title="Category" value={label(detail.relationship?.membership_category)} />
                  <Info title="Fee" value={money(detail.membership?.membership_fee, currency)} /><Info title="Payment status" value={label(detail.membership?.payment_status)} />
                  <Info title="Payment date" value={detail.membership?.payment_date} /><Info title="Join date" value={detail.membership?.join_date} />
                  <Info title="Renewal date" value={detail.membership?.renewal_date} /><Info title="Expiry date" value={detail.membership?.expiry_date} />
                </div>{detail.membership?.admin_notes ? <div className="mt-4 rounded-lg bg-secondary/50 p-3 text-sm"><strong>Admin notes:</strong> {detail.membership.admin_notes}</div> : null}</TabsContent>

                <TabsContent value="sports" className="pt-4 space-y-3">
                  {!(detail.sportProfiles || []).length ? <p className="text-sm text-muted-foreground">No sport profile recorded.</p> :
                    detail.sportProfiles.map(profile => {
                      const sport = (meta.sports || []).find(item => String(item.id) === String(profile.sport_id));
                      return <div key={profile.id || profile.sport_id} className="rounded-xl border p-4">
                        <div className="flex items-center justify-between"><p className="font-semibold">{sport?.name || profile.sport || 'Sport'}</p><Badge variant="outline">{label(profile.status)}</Badge></div>
                        <div className="grid sm:grid-cols-3 gap-3 mt-3">
                          <Info title="Skill level" value={profile.skill_level} /><Info title="Playing category" value={profile.playing_category} />
                          {sport?.settings?.rating?.enabled !== false ? <>
                            <Info title={sport?.settings?.rating?.label || profile.rating_system || 'External rating'} value={profile.rating_value ?? profile.dupr_doubles_rating ?? profile.dupr_rating} />
                            <Info title={sport?.settings?.rating?.id_label || 'Rating ID'} value={profile.external_rating_id || profile.dupr_id} />
                            {(sport?.settings?.rating?.variants || []).map(variant => {
                              const metadata = parseJson(profile.rating_metadata_json, {});
                              const legacyValue = variant.key === 'singles' ? profile.dupr_singles_rating : variant.key === 'doubles' ? profile.dupr_doubles_rating : undefined;
                              return <Info key={variant.key} title={variant.label || label(variant.key)} value={metadata?.[variant.key] ?? legacyValue} />;
                            })}
                          </> : null}
                        </div>
                      </div>;
                    })}
                </TabsContent>

                <TabsContent value="payments" className="pt-4 space-y-3">
                  <div className="flex flex-wrap justify-end gap-2">
                    {detail.membership?.payment_status !== 'paid' && gateway?.supports_payments !== false ? <Button size="sm" onClick={createMembershipPayment} disabled={saving}><WalletCards className="w-3.5 h-3.5 mr-1.5" />Create / copy payment link</Button> : null}
                    {(detail.payments || []).some(payment => payment.purpose_type === 'membership' && payment.provider_checkout_id && payment.payment_status !== 'paid') ? <Button size="sm" variant="outline" onClick={verifyMembershipPayment} disabled={saving}><ShieldCheck className="w-3.5 h-3.5 mr-1.5" />Verify payment</Button> : null}
                  </div>
                  {!(detail.payments || []).length ? <p className="text-sm text-muted-foreground">No payment records.</p> :
                    detail.payments.map(payment => <div key={payment.id} className="rounded-lg border p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold">{label(payment.purpose_type || payment.payment_type || 'Payment')}</p>
                        <p className="text-xs text-muted-foreground">{label(payment.provider || payment.payment_method)} {payment.payment_date ? ` · ${payment.payment_date}` : ''}</p>
                        {payment.provider_checkout_url && payment.payment_status !== 'paid' ? <button type="button" className="mt-1 text-xs text-primary hover:underline" onClick={async () => { try { await navigator.clipboard.writeText(payment.provider_checkout_url); toast.success('Payment link copied'); } catch { window.prompt('Copy payment link', payment.provider_checkout_url); } }}>Copy payment link</button> : null}
                      </div>
                      <div className="sm:text-right"><p className="font-semibold">{money(payment.amount, payment.currency || currency)}</p><Badge variant="outline">{label(payment.payment_status)}</Badge></div>
                    </div>)}
                  <p className="text-[11px] text-muted-foreground">Online membership payments are confirmed by the connected club gateway and activate the membership automatically. Verify payment remains a manual recovery tool.</p>
                </TabsContent>

                <TabsContent value="training" className="pt-4 space-y-3">
                  <div className="flex justify-end"><Button size="sm" onClick={() => setTrainingOpen(true)}><Plus className="w-3.5 h-3.5 mr-1" />Add training</Button></div>
                  {!(detail.training || []).length ? <p className="text-sm text-muted-foreground">No training history recorded.</p> :
                    detail.training.map(item => <div key={item.id} className="rounded-lg border p-3"><div className="flex justify-between gap-2"><p className="font-semibold text-sm">{item.training_name}</p><Badge variant="outline">{label(item.status)}</Badge></div><p className="text-xs text-muted-foreground mt-1">{[item.sport, item.level_category, item.provider, item.completion_date].filter(Boolean).join(' · ')}</p></div>)}
                </TabsContent>

                <TabsContent value="qualifications" className="pt-4 space-y-3">
                  <div className="flex justify-end"><Button size="sm" onClick={() => setQualificationOpen(true)}><Plus className="w-3.5 h-3.5 mr-1" />Add qualification</Button></div>
                  {!(detail.qualifications || []).length ? <p className="text-sm text-muted-foreground">No qualifications recorded.</p> :
                    detail.qualifications.map(item => <div key={item.id} className="rounded-lg border p-3"><div className="flex justify-between gap-2"><p className="font-semibold text-sm">{item.title}</p><Badge variant="outline">{label(item.verification_status)}</Badge></div><p className="text-xs text-muted-foreground mt-1">{[item.sport, item.level, item.governing_body, item.award_date].filter(Boolean).join(' · ')}</p></div>)}
                </TabsContent>

                <TabsContent value="consents" className="pt-4 grid md:grid-cols-2 gap-2">
                  {!(detail.consents || []).length ? <p className="text-sm text-muted-foreground">No consent records.</p> :
                    detail.consents.map(item => <div key={item.id} className="rounded-lg border p-3"><div className="flex justify-between gap-2"><p className="text-sm font-semibold">{label(item.consent_type)}</p><Badge variant="outline">{label(item.status)}</Badge></div><p className="text-xs text-muted-foreground mt-2">{item.response_text || 'No response text stored'}</p><p className="text-[10px] text-muted-foreground mt-2">Version {item.consent_version || '—'} · {item.recorded_at || 'date not recorded'}</p></div>)}
                </TabsContent>

                <TabsContent value="history" className="pt-4 space-y-2">
                  {!(detail.sportingHistory || []).length ? <p className="text-sm text-muted-foreground">No linked competition history yet.</p> :
                    detail.sportingHistory.slice(0, 100).map(item => <div key={item.id} className="rounded-lg border p-3"><div className="flex justify-between gap-2"><div><p className="text-sm font-semibold">{item.competition_name}</p><p className="text-xs text-muted-foreground">{item.competition_type} · {item.date ? String(item.date).slice(0, 10) : '—'} · {item.stage||('Round '+(item.round??'—'))}{item.medal?' · '+item.medal+' medal':''}</p></div><Badge variant="outline">{label(item.result)}</Badge></div><p className="text-xs mt-2">{item.score_for}–{item.score_against}{item.partner_names?.length ? ` · Partner: ${item.partner_names.join(', ')}` : ''}</p></div>)}
                </TabsContent>
              </Tabs>
            </div>
          ) : <p className="mt-6 text-sm text-muted-foreground">No membership record selected.</p>}
        </SheetContent>
      </Sheet>

      <Dialog open={broadcastOpen} onOpenChange={open => { setBroadcastOpen(open); if (!open) setBroadcastResult(null); }}>
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Megaphone className="w-5 h-5 text-primary" />Club Broadcast Centre</DialogTitle>
            <DialogDescription>Publish once in RallyHub, alert linked members, then share the same message to the appropriate existing Clare Pickleball WhatsApp group.</DialogDescription>
          </DialogHeader>

          {!broadcastResult ? (
            <div className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <Label>Title</Label>
                  <Input className="mt-1" value={broadcastForm.title} onChange={event => setBroadcastForm(previous => ({ ...previous, title:event.target.value }))} placeholder="e.g. Monday session update" maxLength={220} />
                </div>
                <div className="sm:col-span-2">
                  <Label>Message</Label>
                  <Textarea className="mt-1 min-h-32" value={broadcastForm.message} onChange={event => setBroadcastForm(previous => ({ ...previous, message:event.target.value }))} placeholder="Write the club message once. RallyHub will use the same wording for the in-app post and WhatsApp handoff." maxLength={8000} />
                </div>
                <div className="sm:col-span-2">
                  <Label>Optional link</Label>
                  <Input className="mt-1" value={broadcastForm.linkUrl} onChange={event => setBroadcastForm(previous => ({ ...previous, linkUrl:event.target.value }))} placeholder="https://rallyhub.ie/..." />
                </div>
                <div>
                  <Label>RallyHub audience</Label>
                  <Select value={broadcastForm.audienceType} onValueChange={value => setBroadcastForm(previous => ({ ...previous, audienceType:value }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all_active">All active members</SelectItem>
                      <SelectItem value="selected" disabled={selected.size === 0}>Selected members ({selected.size})</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {broadcastForm.audienceType === 'selected'
                      ? `${selected.size} selected in the membership table · ${selectedBroadcastUserIds().length} linked RallyHub account${selectedBroadcastUserIds().length === 1 ? '' : 's'}`
                      : `${broadcastData.audience?.eligibleMemberCount || 0} active membership records · ${broadcastData.audience?.linkedTargetCount || 0} currently linked to RallyHub`}
                  </p>
                </div>
                <div>
                  <Label>Suggested WhatsApp group</Label>
                  <Select value={broadcastForm.whatsappGroupKey} onValueChange={value => setBroadcastForm(previous => ({ ...previous, whatsappGroupKey:value }))} disabled={!broadcastForm.includeWhatsApp}>
                    <SelectTrigger className="mt-1"><SelectValue placeholder="Choose group" /></SelectTrigger>
                    <SelectContent>
                      {(broadcastData.groups || []).map(group => <SelectItem key={group.key} value={group.key}>{group.name}{group.isDefault ? ' · default' : ''}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <p className="mt-1 text-[11px] text-muted-foreground">RallyHub cannot silently post into an existing WhatsApp Community group. It opens the prepared message and tells you which group to choose.</p>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-2">
                <label className="rounded-xl border border-border p-3 flex items-start gap-2 cursor-pointer">
                  <Checkbox checked disabled className="mt-0.5" />
                  <span><span className="text-sm font-semibold block">In-app</span><span className="text-[11px] text-muted-foreground">Always published to RallyHub</span></span>
                </label>
                <label className="rounded-xl border border-border p-3 flex items-start gap-2 cursor-pointer">
                  <Checkbox checked={broadcastForm.sendPush} onCheckedChange={checked => setBroadcastForm(previous => ({ ...previous, sendPush:checked === true }))} className="mt-0.5" />
                  <span><span className="text-sm font-semibold block">Push alert</span><span className="text-[11px] text-muted-foreground">Notify linked members who enabled push</span></span>
                </label>
                <label className="rounded-xl border border-border p-3 flex items-start gap-2 cursor-pointer">
                  <Checkbox checked={broadcastForm.includeWhatsApp} onCheckedChange={checked => setBroadcastForm(previous => ({ ...previous, includeWhatsApp:checked === true }))} className="mt-0.5" />
                  <span><span className="text-sm font-semibold block">WhatsApp</span><span className="text-[11px] text-muted-foreground">Prepare a one-tap group handoff</span></span>
                </label>
              </div>

              <label className="flex items-center gap-2 text-sm"><Checkbox checked={broadcastForm.pinned} onCheckedChange={checked => setBroadcastForm(previous => ({ ...previous, pinned:checked === true }))} /> Pin this update above other club updates</label>

              {(broadcastForm.title || broadcastForm.message) && (
                <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Member preview</p>
                  <p className="mt-2 font-black">{broadcastForm.title || 'Broadcast title'}</p>
                  <p className="mt-2 text-sm text-muted-foreground whitespace-pre-line">{broadcastForm.message || 'Your message will appear here.'}</p>
                  {broadcastForm.linkUrl && <p className="mt-2 text-xs text-primary break-all">{broadcastForm.linkUrl}</p>}
                </div>
              )}

              <DialogFooter>
                <Button variant="outline" onClick={() => setBroadcastOpen(false)} disabled={broadcastBusy}>Cancel</Button>
                <Button onClick={publishBroadcast} disabled={broadcastBusy || !broadcastForm.title.trim() || !broadcastForm.message.trim()}><Send className="w-4 h-4 mr-1.5" />{broadcastBusy ? 'Publishing…' : 'Publish in RallyHub'}</Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="rounded-xl border border-green-500/25 bg-green-500/5 p-4 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-green-500 mt-0.5 shrink-0" />
                <div><p className="font-bold">Published in RallyHub</p><p className="text-sm text-muted-foreground mt-1">{broadcastResult.broadcast?.linkedTargetCount || 0} linked member{broadcastResult.broadcast?.linkedTargetCount === 1 ? '' : 's'} can see this update in the member app. Push delivered to {broadcastResult.broadcast?.pushSent || 0} subscribed device{broadcastResult.broadcast?.pushSent === 1 ? '' : 's'}.</p></div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div className="rounded-xl border p-3"><p className="text-[10px] uppercase text-muted-foreground">In-app</p><p className="mt-1 font-black">Published ✓</p></div>
                <div className="rounded-xl border p-3"><p className="text-[10px] uppercase text-muted-foreground">Push</p><p className="mt-1 font-black">{broadcastResult.broadcast?.pushSent || 0}/{broadcastResult.broadcast?.pushSubscriptionCount || 0}</p></div>
                <div className="rounded-xl border p-3"><p className="text-[10px] uppercase text-muted-foreground">WhatsApp</p><p className="mt-1 font-black">{broadcastResult.broadcast?.whatsappStatus === 'posted' ? 'Posted ✓' : broadcastResult.broadcast?.whatsappStatus === 'pending' ? 'Ready to share' : 'Not selected'}</p></div>
              </div>

              {broadcastResult.broadcast?.whatsappStatus !== 'not_requested' && (
                <div className="rounded-xl border border-green-500/25 p-4 space-y-3">
                  <div className="flex items-start gap-3"><Smartphone className="w-5 h-5 text-green-500 mt-0.5" /><div><p className="font-bold">Post to {broadcastResult.whatsappGroupName || 'WhatsApp'}</p><p className="text-xs text-muted-foreground mt-1">Tap Share to WhatsApp on your phone, choose <strong className="text-foreground">{broadcastResult.whatsappGroupName || 'the suggested group'}</strong>, then send. RallyHub never exposes or uploads the Community membership list.</p></div></div>
                  <div className="rounded-lg bg-secondary/40 p-3 text-sm whitespace-pre-line">{broadcastResult.whatsappText}</div>
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={shareBroadcastToWhatsApp}><Share2 className="w-4 h-4 mr-1.5" />Share to WhatsApp</Button>
                    <Button variant="outline" onClick={copyWhatsAppBroadcast}><ClipboardCopy className="w-4 h-4 mr-1.5" />Copy message</Button>
                    {broadcastResult.broadcast?.whatsappStatus !== 'posted' && <Button variant="outline" onClick={markWhatsAppPosted}><CheckCircle2 className="w-4 h-4 mr-1.5" />Mark as posted</Button>}
                  </div>
                </div>
              )}

              <DialogFooter className="gap-2 sm:gap-0">
                <Button variant="outline" onClick={() => { setBroadcastResult(null); setBroadcastForm(previous => ({ ...previous, title:'', message:'', linkUrl:'', pinned:false })); }}>New broadcast</Button>
                <Button onClick={() => setBroadcastOpen(false)}>Done</Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={membershipSourceOpen} onOpenChange={setMembershipSourceOpen}>
        <DialogContent className="max-w-6xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Spond Club · Reconciliation & Import</DialogTitle>
            <DialogDescription>
              Secure, tenant-scoped access to the club’s Spond membership roster. This connection is separate from RallyHub’s Spond event/attendance tools.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2"><ShieldCheck className="w-4 h-4 text-primary" /><strong>Read-only connection</strong><Badge variant="outline">Preview only</Badge></div>
            <p className="mt-1 text-xs text-muted-foreground">RallyHub can sign in to Spond Club, read the selected Club membership roster and compare it with RallyHub. Preview does not create, update or delete member records in either system.</p>
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <div className="rounded-xl border p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div><p className="font-semibold">Secure connection</p><p className="text-xs text-muted-foreground">Credentials stay in Base44 backend secrets. RallyHub stores only the logical secret reference.</p></div>
                <Badge variant={membershipSourceData.connection?.status === 'active' ? 'default' : 'outline'}>{membershipSourceData.connection ? label(membershipSourceData.connection.status) : 'Not connected'}</Badge>
              </div>

              {membershipSourceData.canConfigureCredentialReference ? <div>
                <Label>Secret reference</Label>
                <Input className="mt-1 font-mono" value={membershipSourceCredentialReference} onChange={event => setMembershipSourceCredentialReference(event.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'))} placeholder="SPOND_CLUB" />
                <p className="mt-1 text-[11px] text-muted-foreground">This is a secret name prefix, never the Spond email or password itself.</p>
              </div> : null}

              <div className="rounded-lg bg-secondary/40 p-3 text-xs">
                <div className="flex items-center justify-between gap-2"><span className="font-medium">Backend credentials</span><Badge variant="outline" className={membershipSourceData.credentialsConfigured ? 'text-green-700' : 'text-amber-700'}>{membershipSourceData.credentialsConfigured ? 'Configured' : 'Setup required'}</Badge></div>
                {membershipSourceData.requiredSecretNames ? <p className="mt-2 text-muted-foreground">Required Base44 secrets: <span className="font-mono text-foreground">{Object.values(membershipSourceData.requiredSecretNames).filter(Boolean).join(' + ')}</span></p> : null}
                <p className="mt-1 text-muted-foreground">Never paste a Spond password into RallyHub or this chat.</p>
              </div>

              {membershipSourceData.connection ? <div className="grid sm:grid-cols-2 gap-3 text-sm">
                <Info title="Connected Spond Club" value={membershipSourceData.connection.external_club_name || membershipSourceData.connection.external_club_id} />
                <Info title="Mode" value={label(membershipSourceData.connection.connection_mode)} />
                <Info title="Source of truth" value="RallyHub · Spond read-only comparison" />
                <Info title="Last verified" value={membershipSourceData.connection.last_verified_at ? new Date(membershipSourceData.connection.last_verified_at).toLocaleString() : null} />
              </div> : null}

              {membershipSourceData.connection?.last_error ? <div className="rounded-lg border border-amber-300 bg-amber-50/60 dark:bg-amber-950/20 p-3 text-xs text-amber-800 dark:text-amber-200">{membershipSourceData.connection.last_error}</div> : null}

              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={discoverSpondMembershipClubs} disabled={!!membershipSourceBusy}>
                  <RefreshCw className={`w-4 h-4 mr-2 ${membershipSourceBusy === 'discover' ? 'animate-spin' : ''}`} />Discover Spond Clubs
                </Button>
                {membershipSourceData.connection ? <Button variant="outline" onClick={verifySpondMembershipSource} disabled={!!membershipSourceBusy}><ShieldCheck className="w-4 h-4 mr-2" />Verify connection</Button> : null}
              </div>
            </div>

            <div className="rounded-xl border p-4 space-y-3">
              <div><p className="font-semibold">Spond Club membership roster</p><p className="text-xs text-muted-foreground">Choose the Spond Club whose member-management roster belongs to this RallyHub club. This is separate from ordinary Spond App groups and events.</p></div>
              {membershipSourceClubs.length ? <>
                <Select value={membershipSourceClubId || undefined} onValueChange={setMembershipSourceClubId}>
                  <SelectTrigger><SelectValue placeholder="Choose Spond Club" /></SelectTrigger>
                  <SelectContent>{membershipSourceClubs.map(club => <SelectItem key={club.id} value={String(club.id)}>{club.name}</SelectItem>)}</SelectContent>
                </Select>
                <Button onClick={saveSpondMembershipSource} disabled={!!membershipSourceBusy || !membershipSourceClubId}>{membershipSourceBusy === 'save' ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}Save read-only source</Button>
              </> : membershipSourceData.connection ? <div className="rounded-lg bg-secondary/40 p-3 text-sm"><strong>{membershipSourceData.connection.external_club_name || 'Spond Club'}</strong><p className="mt-1 text-xs text-muted-foreground">Use Discover Spond Clubs if you need to review or change the Club membership source.</p></div> : <div className="rounded-lg bg-secondary/40 p-3 text-sm text-muted-foreground">Discover Spond Clubs after the Base44 secrets are configured, then select the Club whose membership roster RallyHub should compare.</div>}

              {membershipSourceData.connection ? <div className="pt-2 border-t space-y-2">
                <Button className="w-full" onClick={previewSpondMembershipMembers} disabled={!!membershipSourceBusy}>{membershipSourceBusy === 'preview' ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Users className="w-4 h-4 mr-2" />}Preview Spond members</Button>
                <p className="text-[11px] text-center text-muted-foreground">The preview matches identities by existing Spond ID, email, mobile, or name + date of birth. Ambiguous records are never auto-linked.</p>
              </div> : null}
            </div>
          </div>

          {membershipSourcePreview ? <div className="rounded-xl border overflow-hidden">
            <div className="p-4 border-b">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div><p className="font-semibold">Read-only member preview</p><p className="text-xs text-muted-foreground">{membershipSourcePreview.source?.club_name || 'Spond Club membership roster'} · previewed {membershipSourcePreview.previewedAt ? new Date(membershipSourcePreview.previewedAt).toLocaleString() : 'now'}</p></div>
                <Badge variant="outline">No records changed</Badge>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-9 gap-2 mt-3">
                {[
                  ['Spond records','total'],
                  ['Current in Spond','current'],
                  ['Active','active'],
                  ['Pending request','unprocessed'],
                  ['Deactivated','deactivated'],
                  ['Matched current','matched'],
                  ['Current needs review','ambiguous'],
                  ['RallyHub members','rallyhub_members'],
                  ['Missing from Spond','rallyhub_missing_from_spond']
                ].map(([title,key]) => <div key={key} className="rounded-lg bg-secondary/40 p-2.5 min-h-[78px] h-full flex flex-col justify-between"><p className="text-[10px] uppercase text-muted-foreground leading-4 min-h-8">{title}</p><p className="text-lg font-black mt-1 leading-none">{membershipSourcePreview.counts?.[key] || 0}</p></div>)}
              </div>
              <div className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
                <div><p className="font-semibold">Prepare new-member Spond import</p><p className="text-xs text-muted-foreground mt-1">Export only paid RallyHub applicants not matched in the current Spond Club roster. The file starts fresh each time — no accumulated spreadsheet. Verify identities in Spond before importing. Additional subgroups are assigned manually after import.</p></div>
                <p className="text-xs font-medium">Eligible for export: {paidSpondMissing(membershipSourcePreview.rallyhubMissing).length} · Selected: {spondExportSelection.length}</p>
                <div className="grid sm:grid-cols-2 gap-2 max-h-48 overflow-auto">
                  {paidSpondMissing(membershipSourcePreview.rallyhubMissing).map(member => <label key={member.person_id} className="flex items-center gap-2 text-sm rounded-md border p-2 cursor-pointer"><Checkbox checked={spondExportSelection.includes(member.person_id)} onCheckedChange={checked => setSpondExportSelection(old => checked ? [...old,member.person_id] : old.filter(id=>id!==member.person_id))}/><span>{member.full_name}</span></label>)}
                </div>
                <div className="flex flex-wrap gap-2"><Button size="sm" disabled={spondExportBusy || !spondExportSelection.length} onClick={downloadSpondMemberBatch}><Download className="w-4 h-4 mr-1.5" />{spondExportBusy ? 'Preparing workbook…' : `Download Spond import (${spondExportSelection.length})`}</Button><Button size="sm" variant="outline" onClick={previewSpondMembershipMembers} disabled={!!membershipSourceBusy}><RefreshCw className="w-4 h-4 mr-1.5" />Recheck after import</Button></div>
                <p className="text-[11px] text-muted-foreground">Imported? Run Recheck after import. Matched members disappear automatically from the next export. WhatsApp onboarding remains manual.</p>
              </div>
              {(membershipSourcePreview.rallyhubMissing || []).length ? <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50/60 dark:bg-amber-950/20 p-3">
                <p className="text-xs font-semibold text-amber-900 dark:text-amber-100">RallyHub members with no current Spond Club record</p>
                <div className="mt-2 space-y-1">{membershipSourcePreview.rallyhubMissing.map(member => <div key={member.person_id} className="text-xs text-amber-900 dark:text-amber-100"><strong>{member.full_name || 'Unnamed member'}</strong>{member.member_id ? ` · ${member.member_id}` : ''}{member.membership_status ? ` · ${label(member.membership_status)}` : ''}</div>)}</div>
              </div> : <div className="mt-3 rounded-lg border border-green-300 bg-green-50/60 dark:bg-green-950/20 p-3 text-xs text-green-900 dark:text-green-100"><strong>Reverse check clear:</strong> every current RallyHub member has a current Spond Club record.</div>}
              {(membershipSourcePreview.counts?.new || membershipSourcePreview.counts?.person_without_membership) ? <p className="mt-2 text-[11px] text-muted-foreground">Current Spond records not yet reconciled: {membershipSourcePreview.counts?.new || 0} new candidate{membershipSourcePreview.counts?.new === 1 ? '' : 's'} · {membershipSourcePreview.counts?.person_without_membership || 0} existing RallyHub person{membershipSourcePreview.counts?.person_without_membership === 1 ? '' : 's'} without membership. Deactivated Spond records are historical and are not treated as new candidates.</p> : <p className="mt-2 text-[11px] text-muted-foreground">Deactivated Spond records are shown for history only and are excluded from new-candidate and current-match counts.</p>}
            </div>
            <div className="max-h-[420px] overflow-auto">
              <Table>
                <TableHeader className="sticky top-0 bg-background"><TableRow><TableHead>Spond member</TableHead><TableHead>Contact</TableHead><TableHead>Spond status</TableHead><TableHead>RallyHub comparison</TableHead></TableRow></TableHeader>
                <TableBody>{(membershipSourcePreview.rows || []).map(row => <TableRow key={row.external_member_id}>
                  <TableCell><p className="font-medium text-sm">{row.full_name}</p><p className="text-[10px] text-muted-foreground font-mono">{row.external_member_id}</p></TableCell>
                  <TableCell className="text-xs"><p>{row.email || 'No email'}</p><p className="text-muted-foreground">{row.mobile || 'No mobile'}</p></TableCell>
                  <TableCell className="text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={row.source_lifecycle === 'deactivated' ? 'outline' : row.source_lifecycle === 'unprocessed' ? 'secondary' : 'default'}>{row.source_lifecycle === 'deactivated' ? 'Deactivated' : row.source_lifecycle === 'unprocessed' ? 'Pending request' : 'Active'}</Badge>
                      {[row.source_status, row.source_role, ...(row.source_roles || [])].filter(Boolean).map((value,index) => <span key={`${value}-${index}`} className="text-muted-foreground">{index ? '· ' : ''}{value}</span>)}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={row.source_lifecycle === 'deactivated' ? 'outline' : row.match_status === 'matched' ? 'default' : 'outline'}>
                      {row.source_lifecycle === 'deactivated'
                        ? (row.match_status === 'matched' ? 'Historical · matched' : 'Historical · deactivated')
                        : row.match_status === 'person_without_membership' ? 'Person found · no membership'
                        : row.match_status === 'new' ? 'New candidate'
                        : row.match_status === 'ambiguous' ? 'Review required'
                        : 'Matched'}
                    </Badge>
                    {row.candidates?.[0]?.full_name ? <div className="mt-1 text-[11px] text-muted-foreground">
                      <p>{row.candidates[0].full_name}{row.candidates[0].member_id ? ` · ${row.candidates[0].member_id}` : ''}</p>
                      {row.candidates[0].membership_type || row.candidates[0].membership_status || row.candidates[0].payment_status ? <p>{[row.candidates[0].membership_type ? label(row.candidates[0].membership_type) : null, row.candidates[0].membership_status ? label(row.candidates[0].membership_status) : null, row.candidates[0].payment_status ? label(row.candidates[0].payment_status) : null].filter(Boolean).join(' · ')}</p> : null}
                    </div> : null}
                  </TableCell>
                </TableRow>)}</TableBody>
              </Table>
            </div>
          </div> : null}

          <DialogFooter className="gap-2 sm:gap-0">
            {membershipSourceData.connection ? <Button variant="ghost" className="mr-auto text-destructive" onClick={disconnectSpondMembershipSource} disabled={!!membershipSourceBusy}>Disconnect source</Button> : null}
            <Button variant="outline" onClick={() => setMembershipSourceOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!approvedFollowUp} onOpenChange={open => {if(!open)setApprovedFollowUp(null);}}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Membership payment request · {approvedFollowUp?.request?.fullName}</DialogTitle>
            <DialogDescription>This applicant has already completed the membership form and received club approval. A secure SumUp payment link is ready to send; no second form is needed.</DialogDescription>
          </DialogHeader>
          <div className="rounded-xl border bg-secondary/20 p-4 text-sm whitespace-pre-wrap break-words max-h-80 overflow-auto">{approvedFollowUp?.message}</div>
          <p className="text-xs text-muted-foreground">Opening WhatsApp does not send the message; press Send within WhatsApp. The applicant will go straight to the secure SumUp checkout.</p>
          <DialogFooter className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={()=>setApprovedFollowUp(null)}>Close</Button>
            <Button variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(approvedFollowUp?.message||'');toast.success('Follow-up message copied')}catch{toast.error('Clipboard unavailable')}}}><ClipboardCopy className="w-4 h-4 mr-1.5"/>Copy</Button>
            <Button variant="outline" disabled={!!applicationBusyId||!approvedFollowUp?.email} onClick={emailApprovedFollowUp}><Mail className="w-4 h-4 mr-1.5"/>Send email</Button>
            <Button disabled={!approvedFollowUp?.message||whatsappNumber(approvedFollowUp?.mobile).length<10} onClick={()=>{
              const url='https://wa.me/'+whatsappNumber(approvedFollowUp.mobile)+'?text='+encodeURIComponent(approvedFollowUp.message);
              window.open(url,'_blank','noopener,noreferrer');
              toast.info('WhatsApp opened. Press Send there to deliver your message.');
            }}><MessageCircle className="w-4 h-4 mr-1.5"/>Open WhatsApp</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!communicationPreview} onOpenChange={open => { if (!open) setCommunicationPreview(null); }}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Preview membership reminder</DialogTitle>
            <DialogDescription>
              Review exactly what will go out before you send it. You can still choose to send directly from the application row when you do not need a preview.
            </DialogDescription>
          </DialogHeader>
          <Tabs value={previewChannel} onValueChange={setPreviewChannel}>
            <TabsList>
              <TabsTrigger value="email"><Mail className="w-3.5 h-3.5 mr-1.5" />Email</TabsTrigger>
              <TabsTrigger value="whatsapp"><MessageCircle className="w-3.5 h-3.5 mr-1.5" />WhatsApp</TabsTrigger>
            </TabsList>
            <TabsContent value="email" className="pt-4 space-y-3">
              <div className="rounded-lg border bg-secondary/20 p-3 text-xs">
                <div><strong>To:</strong> {communicationPreview?.email?.to || communicationPreview?.application?.email || '—'}</div>
                <div className="mt-1"><strong>Subject:</strong> {communicationPreview?.email?.subject || '—'}</div>
              </div>
              <div className="rounded-xl border bg-white overflow-hidden">
                <iframe
                  title="Membership reminder email preview"
                  srcDoc={communicationPreview?.email?.htmlBody || ''}
                  className="w-full h-[520px] bg-white"
                />
              </div>
            </TabsContent>
            <TabsContent value="whatsapp" className="pt-4">
              <div className="rounded-xl border bg-secondary/20 p-4 text-sm leading-6 whitespace-pre-wrap">
                {communicationPreview?.whatsapp?.message || 'No WhatsApp preview available.'}
              </div>
            </TabsContent>
          </Tabs>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setCommunicationPreview(null)}>Close</Button>
            {previewChannel === 'email'
              ? <Button disabled={!!applicationBusyId} onClick={() => sendPreviewedCommunication('email')}><Mail className="w-4 h-4 mr-2" />Send email now</Button>
              : <Button disabled={!!applicationBusyId} onClick={() => sendPreviewedCommunication('whatsapp')}><MessageCircle className="w-4 h-4 mr-2" />Open WhatsApp</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addMemberOpen} onOpenChange={setAddMemberOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add member</DialogTitle>
            <DialogDescription>
              RallyHub checks the active tenant for an existing person first. If this person already exists as a guest or player, the new club membership is attached to that identity instead of creating a duplicate.
            </DialogDescription>
          </DialogHeader>
          <div className="grid sm:grid-cols-2 gap-3">
            <div><Label>Full name</Label><Input className="mt-1" value={newMember.full_name} onChange={event => setNewMember(previous => ({ ...previous, full_name: event.target.value }))} /></div>
            <div><Label>Email</Label><Input type="email" className="mt-1" value={newMember.primary_email} onChange={event => setNewMember(previous => ({ ...previous, primary_email: event.target.value }))} /></div>
            <div><Label>Mobile</Label><Input className="mt-1" value={newMember.mobile} onChange={event => setNewMember(previous => ({ ...previous, mobile: event.target.value }))} /></div>
            <div><Label>Date of birth</Label><Input type="date" className="mt-1" value={newMember.date_of_birth} onChange={event => setNewMember(previous => ({ ...previous, date_of_birth: event.target.value }))} /></div>
            <div><Label>Membership ID</Label><Input className="mt-1" value={newMember.member_id} onChange={event => setNewMember(previous => ({ ...previous, member_id: event.target.value }))} /></div>
            <div><Label>Membership season</Label><Input className="mt-1" value={newMember.membership_season} onChange={event => setNewMember(previous => ({ ...previous, membership_season: event.target.value }))} /></div>
            <div><Label>Membership type</Label><Input className="mt-1" value={newMember.membership_type} onChange={event => setNewMember(previous => ({ ...previous, membership_type: event.target.value }))} /></div>
            <div><Label>Membership fee</Label><Input type="number" min="0" step="0.01" className="mt-1" value={newMember.membership_fee} onChange={event => setNewMember(previous => ({ ...previous, membership_fee: event.target.value }))} /></div>
            <div><Label>Membership status</Label><Select value={newMember.membership_status} onValueChange={value => setNewMember(previous => ({ ...previous, membership_status: value }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{(meta.membershipStatuses || []).map(value => <SelectItem key={value} value={value}>{label(value)}</SelectItem>)}</SelectContent></Select></div>
            <div><Label>Payment status</Label><Select value={newMember.payment_status} onValueChange={value => setNewMember(previous => ({ ...previous, payment_status: value }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{(meta.paymentStatuses || []).map(value => <SelectItem key={value} value={value}>{label(value)}</SelectItem>)}</SelectContent></Select></div>
            <div><Label>Relationship</Label><Select value={newMember.relationship_type} onValueChange={value => setNewMember(previous => ({ ...previous, relationship_type: value }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{(meta.relationshipTypes || []).map(value => <SelectItem key={value} value={value}>{label(value)}</SelectItem>)}</SelectContent></Select></div>
            <div><Label>Join date</Label><Input type="date" className="mt-1" value={newMember.join_date} onChange={event => setNewMember(previous => ({ ...previous, join_date: event.target.value }))} /></div>
            <div><Label>Emergency contact</Label><Input className="mt-1" value={newMember.emergency_contact_name} onChange={event => setNewMember(previous => ({ ...previous, emergency_contact_name: event.target.value }))} /></div>
            <div><Label>Emergency relationship</Label><Input className="mt-1" value={newMember.emergency_contact_relationship} onChange={event => setNewMember(previous => ({ ...previous, emergency_contact_relationship: event.target.value }))} /></div>
            <div><Label>Emergency mobile</Label><Input className="mt-1" value={newMember.emergency_mobile} onChange={event => setNewMember(previous => ({ ...previous, emergency_mobile: event.target.value }))} /></div>
            <div className="sm:col-span-2">
              <Label>Sports</Label>
              <div className="mt-2 grid sm:grid-cols-2 gap-2">
                {(meta.sports || []).map(sport => {
                  const checked = (newMember.sport_ids || []).includes(String(sport.id));
                  return <label key={sport.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 cursor-pointer hover:bg-secondary/40">
                    <Checkbox checked={checked} onCheckedChange={value => setNewMember(previous => ({
                      ...previous,
                      sport_ids: value
                        ? [...new Set([...(previous.sport_ids || []), String(sport.id)])]
                        : (previous.sport_ids || []).filter(id => String(id) !== String(sport.id))
                    }))} />
                    <span className="text-sm font-medium">{sport.name}</span>
                    {sport.is_primary ? <Badge variant="outline" className="ml-auto">Primary</Badge> : null}
                  </label>;
                })}
              </div>
            </div>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/60 dark:bg-amber-950/20 dark:border-amber-900 p-3 text-xs text-muted-foreground">
            Identity safety: RallyHub matches against the active tenant before creating a Person. Ambiguous matches are stopped for manual review.
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setAddMemberOpen(false)}>Cancel</Button><Button onClick={createMember} disabled={saving}>{saving ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Plus className="w-4 h-4 mr-2" />}{saving ? 'Adding…' : 'Add member'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit membership record</DialogTitle>
            <DialogDescription>Personal details, club membership and sport profiles stay separate but are linked to one canonical person.</DialogDescription>
          </DialogHeader>
          <Tabs defaultValue="person">
            <TabsList><TabsTrigger value="person">Person</TabsTrigger><TabsTrigger value="membership">Membership</TabsTrigger><TabsTrigger value="sports">Sports</TabsTrigger></TabsList>
            <TabsContent value="person" className="grid sm:grid-cols-2 gap-3 pt-3">
              {[
                ['full_name','Full name'],['preferred_name','Preferred name'],['primary_email','Email'],['mobile','Mobile'],
                ['date_of_birth','Date of birth'],['gender','Gender'],['full_postal_address','Postal address'],['postal_code','Postcode / Eircode'],
                ['emergency_contact_name','Emergency contact'],['emergency_contact_relationship','Relationship'],['emergency_mobile','Emergency mobile'],
                ['communication_preference','Communication preference']
              ].map(([key, title]) => <div key={key} className={key === 'full_postal_address' ? 'sm:col-span-2' : ''}><Label>{title}</Label><Input type={key === 'date_of_birth' ? 'date' : 'text'} className="mt-1" value={editPerson?.[key] || ''} onChange={event => setEditPerson(previous => ({ ...previous, [key]: event.target.value }))} /></div>)}
            </TabsContent>
            <TabsContent value="membership" className="grid sm:grid-cols-2 gap-3 pt-3">
              <div><Label>Membership ID</Label><Input className="mt-1" value={String(editMembership.member_id || '')} onChange={event => setEditMembership(previous => ({ ...previous, member_id: event.target.value }))} /></div>
              <div><Label>Season</Label><Input className="mt-1" value={String(editMembership.membership_season || '')} onChange={event => setEditMembership(previous => ({ ...previous, membership_season: event.target.value }))} /></div>
              <div><Label>Membership type</Label><Input className="mt-1" value={String(editMembership.membership_type || '')} onChange={event => setEditMembership(previous => ({ ...previous, membership_type: event.target.value }))} /></div>
              <div><Label>Membership status</Label><Select value={String(editMembership.membership_status || '')} onValueChange={value => setEditMembership(previous => ({ ...previous, membership_status: value }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{(meta.membershipStatuses || []).map(value => <SelectItem key={value} value={value}>{label(value)}</SelectItem>)}</SelectContent></Select></div>
              <div><Label>Relationship type</Label><Select value={String(editMembership.relationship_type || '')} onValueChange={value => setEditMembership(previous => ({ ...previous, relationship_type: value }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{(meta.relationshipTypes || []).map(value => <SelectItem key={value} value={value}>{label(value)}</SelectItem>)}</SelectContent></Select></div>
              <div><Label>Payment status</Label><Select value={String(editMembership.payment_status || '')} onValueChange={value => setEditMembership(previous => ({ ...previous, payment_status: value }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{(meta.paymentStatuses || []).map(value => <SelectItem key={value} value={value}>{label(value)}</SelectItem>)}</SelectContent></Select></div>
              <div><Label>Membership fee</Label><Input type="number" min="0" step="0.01" className="mt-1" value={editMembership.membership_fee ?? ''} onChange={event => setEditMembership(previous => ({ ...previous, membership_fee: event.target.value }))} /></div>
              <div><Label>Payment date</Label><Input type="date" className="mt-1" value={editMembership.payment_date || ''} onChange={event => setEditMembership(previous => ({ ...previous, payment_date: event.target.value }))} /></div>
              <div><Label>Join date</Label><Input type="date" className="mt-1" value={editMembership.join_date || ''} onChange={event => setEditMembership(previous => ({ ...previous, join_date: event.target.value }))} /></div>
              <div><Label>Renewal date</Label><Input type="date" className="mt-1" value={editMembership.renewal_date || ''} onChange={event => setEditMembership(previous => ({ ...previous, renewal_date: event.target.value }))} /></div>
              <div><Label>Expiry date</Label><Input type="date" className="mt-1" value={editMembership.expiry_date || ''} onChange={event => setEditMembership(previous => ({ ...previous, expiry_date: event.target.value }))} /></div>
              <div className="sm:col-span-2"><Label>Admin notes</Label><Textarea className="mt-1" value={editMembership.admin_notes || ''} onChange={event => setEditMembership(previous => ({ ...previous, admin_notes: event.target.value }))} /></div>
            </TabsContent>
            <TabsContent value="sports" className="space-y-3 pt-3">
              {editSports.map((profile, index) => {
                const sport = (meta.sports || []).find(item => String(item.id) === String(profile.sport_id));
                return <div key={profile.id || profile.sport_id} className="rounded-xl border p-4">
                  <div className="flex items-center justify-between gap-2"><p className="font-semibold">{sport?.name || 'Sport'}</p><Badge variant="outline">{label(profile.status)}</Badge></div>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
                    <div><Label>Status</Label><Select value={profile.status || 'active'} onValueChange={value => setEditSports(previous => previous.map((item, itemIndex) => itemIndex === index ? { ...item, status: value } : item))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="inactive">Inactive</SelectItem></SelectContent></Select></div>
                    <div><Label>Experience</Label><Select value={profile.experience_type || 'current'} onValueChange={value => setEditSports(previous => previous.map((item, itemIndex) => itemIndex === index ? { ...item, experience_type: value } : item))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="current">Current</SelectItem><SelectItem value="previous">Previous</SelectItem><SelectItem value="interested">Interested</SelectItem></SelectContent></Select></div>
                    <div><Label>Skill level</Label><Input className="mt-1" value={profile.skill_level || ''} onChange={event => setEditSports(previous => previous.map((item, itemIndex) => itemIndex === index ? { ...item, skill_level: event.target.value } : item))} /></div>
                    <div><Label>Playing category</Label><Input className="mt-1" value={profile.playing_category || ''} onChange={event => setEditSports(previous => previous.map((item, itemIndex) => itemIndex === index ? { ...item, playing_category: event.target.value } : item))} /></div>
                    <div><Label>Preferred side / position</Label><Input className="mt-1" value={profile.preferred_side || ''} onChange={event => setEditSports(previous => previous.map((item, itemIndex) => itemIndex === index ? { ...item, preferred_side: event.target.value } : item))} /></div>
                    {sport?.settings?.rating?.enabled !== false ? <>
                      <div><Label>Rating system</Label><Input className="mt-1" value={profile.rating_system || sport?.settings?.rating?.system || ''} onChange={event => setEditSports(previous => previous.map((item, itemIndex) => itemIndex === index ? { ...item, rating_system: event.target.value } : item))} /></div>
                      <div><Label>{sport?.settings?.rating?.id_label || 'External rating ID'}</Label><Input className="mt-1" value={profile.external_rating_id || ''} onChange={event => setEditSports(previous => previous.map((item, itemIndex) => itemIndex === index ? { ...item, external_rating_id: event.target.value } : item))} /></div>
                      <div><Label>{sport?.settings?.rating?.label || 'External rating'}</Label><Input type="number" step="0.01" className="mt-1" value={profile.rating_value ?? ''} onChange={event => setEditSports(previous => previous.map((item, itemIndex) => itemIndex === index ? { ...item, rating_value: event.target.value } : item))} /></div>
                      {(sport?.settings?.rating?.variants || []).map(variant => <div key={variant.key}><Label>{variant.label || label(variant.key)}</Label><Input type="number" step="0.01" className="mt-1" value={profile.rating_metadata?.[variant.key] ?? ''} onChange={event => setEditSports(previous => previous.map((item, itemIndex) => itemIndex === index ? { ...item, rating_metadata: { ...(item.rating_metadata || {}), [variant.key]: event.target.value } } : item))} /></div>)}
                    </> : null}
                    <div className="sm:col-span-2 lg:col-span-3"><Label>Sport notes</Label><Textarea className="mt-1" value={profile.notes || ''} onChange={event => setEditSports(previous => previous.map((item, itemIndex) => itemIndex === index ? { ...item, notes: event.target.value } : item))} /></div>
                  </div>
                </div>;
              })}
            </TabsContent>
          </Tabs>
          <DialogFooter><Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button><Button onClick={updateRecord} disabled={saving}>{saving ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}{saving ? 'Saving…' : 'Save changes'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={trainingOpen} onOpenChange={setTrainingOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add training record</DialogTitle><DialogDescription>Training is attached to the canonical person and may be reused by coaching, eligibility and event workflows.</DialogDescription></DialogHeader>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2"><Label>Training name</Label><Input className="mt-1" value={training.trainingName} onChange={event => setTraining(previous => ({ ...previous, trainingName: event.target.value }))} /></div>
            <div><Label>Sport</Label><Select value={training.sportId || 'none'} onValueChange={value => setTraining(previous => ({ ...previous, sportId: value === 'none' ? '' : value }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">General / not sport-specific</SelectItem>{(meta.sports || []).map(sport => <SelectItem key={sport.id} value={String(sport.id)}>{sport.name}</SelectItem>)}</SelectContent></Select></div>
            <div><Label>Status</Label><Select value={training.status} onValueChange={value => setTraining(previous => ({ ...previous, status: value }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{['planned','attended','completed','not_completed','expired'].map(value => <SelectItem key={value} value={value}>{label(value)}</SelectItem>)}</SelectContent></Select></div>
            <div><Label>Completion date</Label><Input type="date" className="mt-1" value={training.completionDate} onChange={event => setTraining(previous => ({ ...previous, completionDate: event.target.value }))} /></div>
            <div><Label>Provider</Label><Input className="mt-1" value={training.provider} onChange={event => setTraining(previous => ({ ...previous, provider: event.target.value }))} /></div>
            <div><Label>Level / category</Label><Input className="mt-1" value={training.levelCategory} onChange={event => setTraining(previous => ({ ...previous, levelCategory: event.target.value }))} /></div>
            <div className="sm:col-span-2"><Label>Notes</Label><Textarea className="mt-1" value={training.notes} onChange={event => setTraining(previous => ({ ...previous, notes: event.target.value }))} /></div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setTrainingOpen(false)}>Cancel</Button><Button onClick={addTraining} disabled={saving}>{saving ? 'Saving…' : 'Add training'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={qualificationOpen} onOpenChange={setQualificationOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add qualification</DialogTitle><DialogDescription>Qualifications stay attached to the canonical person and can support club roles, training and future sports.</DialogDescription></DialogHeader>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2"><Label>Qualification title</Label><Input className="mt-1" value={qualification.title} onChange={event => setQualification(previous => ({ ...previous, title: event.target.value }))} /></div>
            <div><Label>Sport</Label><Select value={qualification.sportId || 'none'} onValueChange={value => setQualification(previous => ({ ...previous, sportId: value === 'none' ? '' : value }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">General / not sport-specific</SelectItem>{(meta.sports || []).map(sport => <SelectItem key={sport.id} value={String(sport.id)}>{sport.name}</SelectItem>)}</SelectContent></Select></div>
            <div><Label>Verification</Label><Select value={qualification.verificationStatus} onValueChange={value => setQualification(previous => ({ ...previous, verificationStatus: value }))}><SelectTrigger className="mt-1"><SelectValue /></SelectTrigger><SelectContent>{['unverified','verified','expired'].map(value => <SelectItem key={value} value={value}>{label(value)}</SelectItem>)}</SelectContent></Select></div>
            <div><Label>Level</Label><Input className="mt-1" value={qualification.level} onChange={event => setQualification(previous => ({ ...previous, level: event.target.value }))} /></div>
            <div><Label>Governing body / provider</Label><Input className="mt-1" value={qualification.governingBody} onChange={event => setQualification(previous => ({ ...previous, governingBody: event.target.value }))} /></div>
            <div><Label>Award date</Label><Input type="date" className="mt-1" value={qualification.awardDate} onChange={event => setQualification(previous => ({ ...previous, awardDate: event.target.value }))} /></div>
            <div><Label>Expiry date</Label><Input type="date" className="mt-1" value={qualification.expiryDate} onChange={event => setQualification(previous => ({ ...previous, expiryDate: event.target.value }))} /></div>
            <div className="sm:col-span-2"><Label>Notes</Label><Textarea className="mt-1" value={qualification.notes} onChange={event => setQualification(previous => ({ ...previous, notes: event.target.value }))} /></div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setQualificationOpen(false)}>Cancel</Button><Button onClick={addQualification} disabled={saving}>{saving ? 'Saving…' : 'Add qualification'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
