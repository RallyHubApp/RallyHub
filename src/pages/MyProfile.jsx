import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { motion } from 'framer-motion';
import { User, Calendar, Trophy, RefreshCw, Link2, CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';
import PageHeader from '@/components/shared/PageHeader';
import GlassCard from '@/components/shared/GlassCard';
import ProfileAvatarUpload from '@/components/profile/ProfileAvatarUpload';
import LinkPlayerModal from '@/components/profile/LinkPlayerModal';
import MemberPerformanceDetails from '@/components/member/MemberPerformanceDetails';

export default function MyProfile() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);

  // Find the player record linked to the current user
  const { data: linkedPlayer } = useQuery({
    queryKey: ['my-player', user?.email],
    queryFn: async () => {
      if (!user?.email) return null;
      const byUserId = await base44.entities.Player.filter({ user_id: user.id });
      if (byUserId.length > 0) return byUserId[0];
      const byEmail = await base44.entities.Player.filter({ linked_user_email: user.email });
      if (byEmail.length > 0) return byEmail[0];
      return null;
    },
    enabled: !!user
  });

  const { data: memberSnapshot } = useQuery({
    queryKey: ['member-profile-self', user?.id],
    queryFn: async () => {
      const res = await base44.functions.invoke('memberPortal', { action: 'self' });
      if (res.data?.error) throw new Error(res.data.error);
      return res.data?.snapshot || null;
    },
    enabled: !!user
  });

  const { data: clubLeaderboard = [] } = useQuery({
    queryKey: ['club-leaderboard', user?.active_tenant_id, user?.active_club_id],
    queryFn: async () => {
      const res = await base44.functions.invoke('getClubLeaderboard', {});
      if (res.data?.error) throw new Error(res.data.error);
      return res.data?.rows || [];
    },
    enabled: !!user?.active_tenant_id && !!user?.active_club_id
  });

  const { data: performance = null } = useQuery({
    queryKey: ['performance-analytics-self'],
    queryFn: async () => {
      const res = await base44.functions.invoke('performanceAnalytics', { action: 'self' });
      if (res.data?.error) throw new Error(res.data.error);
      return res.data || null;
    },
    enabled: !!user,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });

  const { data: fullMemberRecord } = useQuery({
    queryKey: ['membership-record-self', user?.id, user?.active_tenant_id, user?.active_club_id],
    queryFn: async () => {
      const res = await base44.functions.invoke('membershipRecord', { action: 'self_record' });
      if (res.data?.error) throw new Error(res.data.error);
      return res.data?.record || null;
    },
    enabled: !!user
  });

  const { data: allMatches = [] } = useQuery({
    queryKey: ['all-matches'],
    queryFn: () => base44.entities.Match.list('-created_date', 200)
  });

  const [form, setForm] = useState(/** @type {any} */ ({}));

  useEffect(() => {
    const person = memberSnapshot?.person;
    const player = memberSnapshot?.player || linkedPlayer;
    if (person || player || user) {
      setForm({
        full_name: person?.full_name || player?.full_name || user?.full_name || '',
        preferred_name: person?.preferred_name || '',
        primary_email: person?.primary_email || player?.email || user?.email || '',
        mobile: person?.mobile || player?.phone || '',
        date_of_birth: person?.date_of_birth || '',
        age: person?.age ?? '',
        gender: person?.gender || player?.gender || '',
        address_line1: person?.address_line1 || person?.full_postal_address || '',
        address_line2: person?.address_line2 || '',
        town_city: person?.town_city || '',
        county_region: person?.county_region || '',
        postal_code: person?.postal_code || '',
        country: person?.country || '',
        preferred_language: person?.preferred_language || '',
        communication_preference: person?.communication_preference || '',
        emergency_contact_name: person?.emergency_contact_name || memberSnapshot?.member?.emergency_contact || '',
        emergency_contact_relationship: person?.emergency_contact_relationship || '',
        emergency_mobile: person?.emergency_mobile || memberSnapshot?.member?.emergency_mobile || '',
        secondary_emergency_contact_name: person?.secondary_emergency_contact_name || '',
        secondary_emergency_contact_mobile: person?.secondary_emergency_contact_mobile || '',
        age_group: person?.derived_age_group || player?.age_group || '',
        preferred_position: player?.preferred_position || '',
        dupr_id: player?.dupr_id || ''
      });
    }
  }, [memberSnapshot, linkedPlayer, user]);

  const activePlayer = memberSnapshot?.player || linkedPlayer;
  const playerId = activePlayer?.id;
  const clubStats = performance?.profile?.season || clubLeaderboard.find(row => String(row.player_id) === String(playerId || '')) || null;

  // My matches — where this player appears as a participant
  const myMatches = allMatches.filter(m => {
    if (!playerId && !user) return false;
    const pid = playerId;
    return (
      m.team1_player_ids?.includes(pid) ||
      m.team2_player_ids?.includes(pid)
    );
  });

  const upcoming = myMatches.filter(m => m.status === 'Scheduled' || m.status === 'In Progress');
  const saveProfile = async () => {
    setSaving(true);
    try {
      if (linkedPlayer || memberSnapshot?.player || memberSnapshot?.person) {
        const res = await base44.functions.invoke('memberPortal', { action: 'self_update', profile: form });
        if (res.data?.error) throw new Error(res.data.error);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['my-player'] }),
          queryClient.invalidateQueries({ queryKey: ['member-profile-self'] }),
          queryClient.invalidateQueries({ queryKey: ['member-portal-self'] }),
          queryClient.invalidateQueries({ queryKey: ['membership-record-self'] }),
          queryClient.invalidateQueries({ queryKey: ['club-leaderboard'] }),
        ]);
        toast.success('Member profile updated');
      } else {
        await base44.entities.Player.create({
          full_name: form.full_name || user?.full_name || 'Member',
          email: form.primary_email || user?.email || '',
          phone: form.mobile || '',
          gender: form.gender || undefined,
          dupr_id: form.dupr_id || undefined,
          age_group: form.age_group || undefined,
          preferred_position: form.preferred_position || undefined,
          user_id: user.id,
          linked_user_email: user.email,
          wins: 0, losses: 0, matches_played: 0, status: 'Active',
          rating_history: []
        });
        await base44.auth.updateMe({ full_name: form.full_name || user?.full_name });
        await queryClient.invalidateQueries({ queryKey: ['my-player'] });
        await queryClient.invalidateQueries({ queryKey: ['member-profile-self'] });
        toast.success('Player profile created');
      }
      setEditing(false);
    } catch (e) {
      toast.error(e?.message || 'Could not update your profile.');
    } finally {
      setSaving(false);
    }
  };

  const syncDupr = () => {
    if (!form.dupr_id) { toast.error('Enter your DUPR ID first'); return; }
    if (!activePlayer) { toast.error('Save your profile first'); return; }
    toast.info('Live DUPR rating sync is not connected yet. Your DUPR ID can be saved in RallyHub, but ratings will not update automatically until the official DUPR API integration is enabled.');
  };

  const handleLinked = () => {
    queryClient.invalidateQueries({ queryKey: ['my-player'] });
    setLinkOpen(false);
  };

  const initials = (user?.full_name || user?.email || 'U').split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
  const sportingHistory = fullMemberRecord?.sportingHistory || [];
  const consentRows = fullMemberRecord?.consents || [];
  const paymentRows = fullMemberRecord?.payments || [];
  const winsTotal = Number(clubStats?.wins || 0);
  const lossesTotal = Number(clubStats?.losses || 0);
  const drawsTotal = Number(clubStats?.draws || 0);
  const matchesTotal = Number(clubStats?.matches_played || 0);
  const winRate = Math.round(Number(clubStats?.win_rate || 0) * 100);
  const leaderboardRank = clubStats?.rank ?? null;
  const leaderboardPoints = Number(clubStats?.leaderboard_points || 0);
  const eventsPlayed = Number(clubStats?.events_played || 0);

  const profileSections = [
    {
      title: 'Personal details',
      description: 'Your contact and identity information.',
      fields: [
        { label: 'Full name', field: 'full_name', type: 'text' },
        { label: 'Preferred name', field: 'preferred_name', type: 'text' },
        { label: 'Contact email', field: 'primary_email', type: 'email' },
        { label: 'Mobile', field: 'mobile', type: 'tel' },
        { label: 'Date of birth', field: 'date_of_birth', type: 'date' },
        { label: 'Age', field: 'age', readOnly: true },
        { label: 'Age group', field: 'age_group', readOnly: true },
        { label: 'Gender', field: 'gender', options: ['Male','Female','Non-binary','Prefer not to say'] },
      ]
    },
    {
      title: 'Address & communication',
      description: 'Used for club administration and your communication preferences.',
      fields: [
        { label: 'Address line 1', field: 'address_line1', type: 'text' },
        { label: 'Address line 2', field: 'address_line2', type: 'text' },
        { label: 'Town / city', field: 'town_city', type: 'text' },
        { label: 'County / region', field: 'county_region', type: 'text' },
        { label: 'Eircode / postcode', field: 'postal_code', type: 'text' },
        { label: 'Country', field: 'country', type: 'text' },
        { label: 'Preferred language', field: 'preferred_language', type: 'text' },
        { label: 'Communication preference', field: 'communication_preference', type: 'text' },
      ]
    },
    {
      title: 'Emergency contacts',
      description: 'Kept with your member record for club use when needed.',
      fields: [
        { label: 'Primary contact', field: 'emergency_contact_name', type: 'text' },
        { label: 'Relationship', field: 'emergency_contact_relationship', type: 'text' },
        { label: 'Primary mobile', field: 'emergency_mobile', type: 'tel' },
        { label: 'Secondary contact', field: 'secondary_emergency_contact_name', type: 'text' },
        { label: 'Secondary mobile', field: 'secondary_emergency_contact_mobile', type: 'tel' },
      ]
    },
    {
      title: 'Playing profile',
      description: 'Your own playing details. Club and official ratings remain separately controlled.',
      fields: [
        { label: 'DUPR ID', field: 'dupr_id', type: 'text', mono: true },
        { label: 'Preferred side', field: 'preferred_position', options: ['Left Side','Right Side','No Preference'] },
      ]
    }
  ];

  const membershipRows = [
    ['Club', memberSnapshot?.club?.name || activePlayer?.club || '—'],
    ['Relationship', activePlayer?.relationship_type ? String(activePlayer.relationship_type).replaceAll('_',' ') : '—'],
    ['Membership season', memberSnapshot?.member?.membership_season || '—'],
    ['Membership status', memberSnapshot?.member?.membership_status ? String(memberSnapshot.member.membership_status).replaceAll('_',' ') : '—'],
    ['Membership type', memberSnapshot?.member?.membership_type || '—'],
    ['Payment status', memberSnapshot?.member?.payment_status ? String(memberSnapshot.member.payment_status).replaceAll('_',' ') : '—'],
    ['Membership ID', memberSnapshot?.member?.club_membership_id || '—'],
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="My Profile" description="Review and update the personal and playing information RallyHub holds for you" />

      {/* Hero card */}
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="glass rounded-xl p-6 glow-green">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
          <ProfileAvatarUpload
            currentUrl={memberSnapshot?.person?.profile_photo_url || activePlayer?.avatar_url}
            initials={initials}
            position={memberSnapshot?.photoSettings}
            onUploaded={async (url, settings) => {
              const res = await base44.functions.invoke('memberPortal', {
                action: 'photo_update',
                url,
                positionX: settings?.positionX ?? memberSnapshot?.photoSettings?.positionX ?? 50,
                positionY: settings?.positionY ?? memberSnapshot?.photoSettings?.positionY ?? 50,
                zoom: settings?.zoom ?? memberSnapshot?.photoSettings?.zoom ?? 1,
              });
              if (res.data?.error) throw new Error(res.data.error);
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['my-player'] }),
                queryClient.invalidateQueries({ queryKey: ['member-profile-self'] }),
                queryClient.invalidateQueries({ queryKey: ['member-portal-self'] }),
                queryClient.invalidateQueries({ queryKey: ['header-profile'] }),
              ]);
              toast.success('Profile photo updated');
            }}
            onPositionSaved={async (settings) => {
              const url = memberSnapshot?.person?.profile_photo_url || activePlayer?.avatar_url;
              const res = await base44.functions.invoke('memberPortal', { action: 'photo_update', url, ...settings });
              if (res.data?.error) throw new Error(res.data.error);
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['member-profile-self'] }),
                queryClient.invalidateQueries({ queryKey: ['member-portal-self'] }),
                queryClient.invalidateQueries({ queryKey: ['header-profile'] }),
              ]);
              toast.success('Photo position saved');
            }}
          />
          <div className="flex-1 min-w-0">
            <h2 className="text-xl font-bold text-foreground">{user?.full_name || user?.email}</h2>
            <p className="text-sm text-muted-foreground">{user?.email}</p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              {(memberSnapshot?.club?.name || activePlayer?.club) && <Badge className="bg-secondary text-secondary-foreground text-xs">{memberSnapshot?.club?.name || activePlayer?.club}</Badge>}
              {activePlayer ? (
                <Badge className="bg-primary/20 text-primary text-xs"><CheckCircle2 className="w-3 h-3 mr-1" />Player linked</Badge>
              ) : (
                <Button variant="outline" size="sm" className="h-6 text-xs gap-1" onClick={() => setLinkOpen(true)}>
                  <Link2 className="w-3 h-3" /> Link existing record
                </Button>
              )}
            </div>
          </div>
          <div className="text-center shrink-0">
            <p className="text-3xl font-black font-mono text-primary">
              {activePlayer?.dupr_rating != null ? Number(activePlayer.dupr_rating).toFixed(3) : '—'}
            </p>
            <p className="text-xs text-muted-foreground">DUPR Rating</p>
            {activePlayer?.dupr_last_synced && (
              <p className="text-[10px] text-muted-foreground mt-0.5">Synced {activePlayer.dupr_last_synced}</p>
            )}
            {activePlayer?.skill_rating != null && (
              <p className="text-[10px] text-muted-foreground mt-1">Club rating {Number(activePlayer.skill_rating).toFixed(1)}</p>
            )}
          </div>
        </div>
      </motion.div>

      {/* Sporting summary — same authoritative totals as the club leaderboard */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <GlassCard delay={0.05} className="text-center py-3">
          <p className="text-xl font-bold text-foreground">{matchesTotal}</p>
          <p className="text-xs text-muted-foreground">Matches</p>
        </GlassCard>
        <GlassCard delay={0.08} className="text-center py-3">
          <p className="text-xl font-bold text-primary">{winsTotal}</p>
          <p className="text-xs text-muted-foreground">Wins</p>
        </GlassCard>
        <GlassCard delay={0.11} className="text-center py-3">
          <p className="text-xl font-bold text-destructive">{lossesTotal}</p>
          <p className="text-xs text-muted-foreground">Losses</p>
        </GlassCard>
        <GlassCard delay={0.14} className="text-center py-3">
          <p className="text-xl font-bold text-foreground">{drawsTotal}</p>
          <p className="text-xs text-muted-foreground">Draws</p>
        </GlassCard>
        <GlassCard delay={0.17} className="text-center py-3">
          <p className="text-xl font-bold text-foreground">{winRate}%</p>
          <p className="text-xs text-muted-foreground">Win Rate</p>
        </GlassCard>
        <GlassCard delay={0.2} className="text-center py-3">
          <p className="text-xl font-bold text-foreground">{leaderboardRank ? `#${leaderboardRank}` : '—'}</p>
          <p className="text-xs text-muted-foreground">Leaderboard</p>
        </GlassCard>
      </div>
      {clubStats && (
        <p className="text-xs text-muted-foreground -mt-3">Across {eventsPlayed} eligible RallyHub event{eventsPlayed === 1 ? '' : 's'} · {leaderboardPoints} leaderboard point{leaderboardPoints === 1 ? '' : 's'}</p>
      )}

      {/* Tabs */}
      <Tabs defaultValue={new URLSearchParams(window.location.search).get('tab') === 'results' ? 'results' : new URLSearchParams(window.location.search).get('tab') === 'fixtures' ? 'fixtures' : 'profile'}>
        <TabsList className="bg-secondary">
          <TabsTrigger value="profile" className="text-xs gap-1.5"><User className="w-3.5 h-3.5" /> Profile</TabsTrigger>
          <TabsTrigger value="fixtures" className="text-xs gap-1.5"><Calendar className="w-3.5 h-3.5" /> Fixtures ({upcoming.length})</TabsTrigger>
          <TabsTrigger value="results" className="text-xs gap-1.5"><Trophy className="w-3.5 h-3.5" /> Results ({sportingHistory.length})</TabsTrigger>
        </TabsList>

        {/* ── PROFILE TAB ── */}
        <TabsContent value="profile" className="mt-4 space-y-4">
          <GlassCard>
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
              <div>
                <h3 className="text-sm font-semibold text-foreground">My member record</h3>
                <p className="text-xs text-muted-foreground mt-1">This is your own RallyHub member information, regardless of whether you also hold an admin role.</p>
              </div>
              {!editing ? (
                <Button variant="outline" size="sm" onClick={() => setEditing(true)}>Edit my details</Button>
              ) : (
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => setEditing(false)} disabled={saving}>Cancel</Button>
                  <Button size="sm" className="bg-primary text-primary-foreground" onClick={saveProfile} disabled={saving}>
                    {saving ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" />Saving…</> : 'Save changes'}
                  </Button>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-border bg-secondary/25 p-3 mb-5">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">RallyHub sign-in email</p>
              <p className="text-sm font-medium mt-1">{user?.email || '—'}</p>
              <p className="text-[11px] text-muted-foreground mt-1">Changing your contact email below does not change the email you use to sign in.</p>
            </div>

            <div className="space-y-6">
              {profileSections.map(section => (
                <section key={section.title} className="pt-5 first:pt-0 border-t first:border-t-0 border-border">
                  <div className="mb-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{section.title}</h4>
                    <p className="text-xs text-muted-foreground mt-1 normal-case tracking-normal">{section.description}</p>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    {section.fields.map(({ label, field, type, options, mono, readOnly }) => (
                      <div key={field}>
                        <Label className="text-xs text-muted-foreground">{label}</Label>
                        {editing && !readOnly ? (
                          options ? (
                            <Select value={form[field] || ''} onValueChange={value => setForm(prev => ({ ...prev, [field]: value }))}>
                              <SelectTrigger className="mt-1 bg-secondary border-border text-sm">
                                <SelectValue placeholder="Select" />
                              </SelectTrigger>
                              <SelectContent>
                                {options.map(option => <SelectItem key={option} value={option}>{option}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Input
                              type={type || 'text'}
                              value={form[field] || ''}
                              onChange={e => setForm(prev => ({ ...prev, [field]: e.target.value }))}
                              className={`mt-1 bg-secondary border-border text-sm ${mono ? 'font-mono' : ''}`}
                            />
                          )
                        ) : (
                          <p className={`text-sm text-foreground mt-1 break-words ${mono ? 'font-mono' : ''}`}>{form[field] || '—'}</p>
                        )}
                      </div>
                    ))}
                  </div>

                  {section.title === 'Playing profile' && (
                    <div className="mt-4 rounded-lg border border-border bg-secondary/20 p-3">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold">Ratings</p>
                          <p className="text-xs text-muted-foreground mt-1">
                            Official DUPR {activePlayer?.dupr_rating != null ? Number(activePlayer.dupr_rating).toFixed(3) : '—'} · Club rating {activePlayer?.skill_rating != null ? Number(activePlayer.skill_rating).toFixed(1) : '—'}
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={syncDupr}
                          disabled={!activePlayer}
                          className="shrink-0 gap-1.5"
                          title="Live DUPR rating sync will be enabled when the official DUPR API integration is available."
                        >
                          <RefreshCw className="w-3 h-3" />
                          Sync DUPR
                        </Button>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-2">Your DUPR ID is member-editable. Live DUPR rating sync is not connected yet.</p>
                    </div>
                  )}
                </section>
              ))}
            </div>
          </GlassCard>

          <GlassCard>
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Membership</h3>
                <p className="text-xs text-muted-foreground mt-1">Club-managed information is shown here for you to verify, but members cannot change payment or membership status themselves.</p>
              </div>
              <Badge variant="outline" className="text-[10px]">Club managed</Badge>
            </div>
            <div className="grid sm:grid-cols-2 gap-x-5 gap-y-3">
              {membershipRows.map(([label, value]) => (
                <div key={label}>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
                  <p className="text-sm text-foreground mt-0.5 capitalize break-words">{value}</p>
                </div>
              ))}
            </div>
            {!memberSnapshot?.member && (
              <p className="mt-4 text-xs text-amber-600">A separate club membership record is not currently linked to this account. Your personal and playing records are still connected and editable above.</p>
            )}
          </GlassCard>

          <GlassCard>
            <h3 className="text-sm font-semibold text-foreground mb-1">My consents & declarations</h3>
            <p className="text-xs text-muted-foreground mb-4">The current membership consents RallyHub holds for you.</p>
            <div className="grid md:grid-cols-2 gap-2">
              {consentRows.map(consent => (
                <div key={consent.id} className="rounded-lg border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold capitalize">{String(consent.consent_type || '').replaceAll('_',' ')}</p>
                    <Badge variant="outline" className="text-[9px]">{consent.status || '—'}</Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-2">{consent.response_text || 'No response text stored'}</p>
                </div>
              ))}
              {consentRows.length === 0 && <p className="text-xs text-muted-foreground">No consent records are currently linked to this profile.</p>}
            </div>
          </GlassCard>

          <GlassCard>
            <h3 className="text-sm font-semibold text-foreground mb-1">Payments & receipts</h3>
            <p className="text-xs text-muted-foreground mb-4">Your recorded RallyHub club payments. Downloadable receipts will be added when the full payment engine is enabled.</p>
            <div className="space-y-2">
              {paymentRows.map(payment => (
                <div key={payment.id} className="rounded-lg border border-border p-3 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <p className="font-semibold capitalize">{payment.payment_type || payment.purpose_type || 'Payment'}</p>
                    <p className="text-muted-foreground mt-0.5">{payment.payment_method || 'Payment method not recorded'} {payment.payment_date ? `· ${payment.payment_date}` : ''}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">{payment.amount != null ? `€${payment.amount}` : '—'}</p>
                    <p className="text-muted-foreground capitalize">{payment.payment_status || '—'}</p>
                  </div>
                </div>
              ))}
              {paymentRows.length === 0 && <p className="text-xs text-muted-foreground">No payment records are currently linked to this profile.</p>}
            </div>
          </GlassCard>
        </TabsContent>

        {/* ── FIXTURES TAB ── */}
        <TabsContent value="fixtures" className="mt-4">
          <GlassCard>
            <h3 className="text-sm font-semibold text-foreground mb-4">Upcoming Fixtures</h3>
            {upcoming.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">No upcoming matches scheduled</p>
            ) : (
              <div className="space-y-2">
                {upcoming.map((m, i) => {
                  const isTeam1 = m.team1_player_ids?.includes(playerId);
                  const opponent = isTeam1 ? m.team2_names : m.team1_names;
                  return (
                    <motion.div key={m.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
                      className="flex items-center justify-between p-3 bg-secondary rounded-lg">
                      <div>
                        <p className="text-sm font-medium text-foreground">vs {opponent || 'TBD'}</p>
                        {m.scheduled_time && (
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {new Date(m.scheduled_time).toLocaleDateString()} {new Date(m.scheduled_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        )}
                        {m.court && <p className="text-xs text-muted-foreground">Court {m.court}</p>}
                      </div>
                      <Badge className={m.status === 'In Progress' ? 'bg-primary/20 text-primary animate-pulse' : 'bg-secondary text-secondary-foreground'}>
                        {m.status}
                      </Badge>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </GlassCard>
        </TabsContent>

        {/* ── RESULTS TAB ── */}
        <TabsContent value="results" className="mt-4 space-y-4">
          <MemberPerformanceDetails performance={performance} />
          <GlassCard>
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-foreground">My RallyHub Match History</h3>
                <p className="text-xs text-muted-foreground mt-1">Eligible KOTC, Interclub, Tournival and tournament results attached to your player identity.</p>
              </div>
              {clubStats && <Badge variant="outline" className="text-[10px]">Leaderboard #{leaderboardRank || '—'} · {leaderboardPoints} pts</Badge>}
            </div>
            {sportingHistory.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">No eligible RallyHub match history yet.</p>
            ) : (
              <div className="space-y-2">
                {sportingHistory.map((m, i) => (
                  <motion.div
                    key={m.id}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: Math.min(i * 0.02, 0.3) }}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3 bg-secondary rounded-lg"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${m.result === 'win' ? 'bg-primary/20 text-primary' : m.result === 'draw' ? 'bg-amber-500/20 text-amber-600' : 'bg-destructive/20 text-destructive'}`}>
                        {m.result === 'win' ? 'W' : m.result === 'draw' ? 'D' : 'L'}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{m.competition_name || m.competition_type}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {m.competition_type} {m.stage ? '· '+m.stage : ''} {m.medal ? '· '+m.medal+' medal' : ''} {m.round != null ? `· Round ${m.round}` : ''} {m.court != null ? `· Court ${m.court}` : ''}
                        </p>
                        <p className="text-xs text-muted-foreground truncate mt-0.5">vs {(m.opponent_names || []).join(' & ') || '—'}{m.partner_names?.length ? ` · with ${m.partner_names.join(' & ')}` : ''}</p>
                      </div>
                    </div>
                    <div className="sm:text-right shrink-0">
                      <p className="font-mono font-semibold">{m.score_for}-{m.score_against}</p>
                      <p className="text-[10px] text-muted-foreground">{m.date ? new Date(m.date).toLocaleDateString() : ''}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </GlassCard>
        </TabsContent>
      </Tabs>

      <LinkPlayerModal
        open={linkOpen}
        onOpenChange={setLinkOpen}
        user={user}
        onLinked={handleLinked}
      />
    </div>
  );
}