type FindFirst = (entity: string, filters: Array<Record<string, any>>) => Promise<any>;
type PortalContext = { tenant_id?: string; club_id?: string };

const clean = (value: any, max: number) => String(value ?? '').trim().slice(0, max);

export async function resolvePortalIdentity(
  first: FindFirst, actor: any, forcedContext: PortalContext = {}, headerOnly = false,
) {
  const email = clean(actor?.email, 240).toLowerCase();
  const tenantHint = clean(forcedContext?.tenant_id || actor?.active_tenant_id, 180);
  const clubHint = clean(forcedContext?.club_id || actor?.active_club_id, 180);

  let player = await first('Player', [
    { user_id: actor?.id, tenant_id: tenantHint, club_id: clubHint },
    { linked_user_email: email, tenant_id: tenantHint, club_id: clubHint },
    { email, tenant_id: tenantHint, club_id: clubHint },
    { user_id: actor?.id }, { linked_user_email: email }, { email },
  ]);
  let person = await first('Person', [
    { linked_user_id: actor?.id }, { id: player?.person_id }, { primary_email: email },
  ]);
  if (!person && player?.person_id) person = await first('Person', [{ id: player.person_id }]);

  // Access is checked separately by the handler. With both active scope IDs
  // and a linked player, a membership record cannot change the header photo.
  if (headerOnly && player?.id && tenantHint && clubHint) {
    return { player, person, member: null, tenantId: tenantHint, clubId: clubHint };
  }

  // ClubMembership remains authoritative; Member is the legacy read fallback.
  let member = await first('ClubMembership', [
    { person_id: person?.id, tenant_id: tenantHint, club_id: clubHint },
    { person_id: person?.id, club_id: clubHint },
    { person_id: person?.id },
  ]);
  if (!member) {
    member = await first('Member', [
      { player_id: player?.id, tenant_id: tenantHint, club_id: clubHint },
      { primary_email: email, tenant_id: tenantHint, club_id: clubHint },
      { player_id: player?.id }, { primary_email: email },
    ]);
  }
  if (!player && member?.player_id) player = await first('Player', [{ id: member.player_id }]);

  const tenantId = clean(tenantHint || player?.tenant_id || person?.tenant_id || member?.tenant_id, 180);
  const clubId = clean(clubHint || player?.club_id || member?.club_id, 180);
  return { player, person, member, tenantId, clubId };
}

export async function readPortalPhotoSettings(first: FindFirst, actor: any, identity: {
  tenantId: string; clubId: string; person: any; player: any;
}) {
  let settings: any = null;
  try {
    const {tenantId, clubId, person, player}=identity;
    settings = await first('ProfilePhotoSetting', [
      { user_id: actor?.id, tenant_id: tenantId, club_id: clubId },
      { user_id: actor?.id }, { person_id: person?.id }, { player_id: player?.id },
    ]);
  } catch (error) {
    console.warn('profile photo settings unavailable', error instanceof Error ? error.message : String(error));
  }
  return {
    positionX: Number(settings?.position_x ?? 50),
    positionY: Number(settings?.position_y ?? 50),
    zoom: Number(settings?.zoom ?? 1),
  };
}

export async function buildPortalHeaderPhoto(first: FindFirst, actor: any) {
  const identity=await resolvePortalIdentity(first,actor,{},true);
  const url=identity.person?.profile_photo_url || identity.player?.avatar_url || null;
  if (!url) return { url: null, positionX: 50, positionY: 50, zoom: 1 };
  return { url, ...await readPortalPhotoSettings(first, actor, identity) };
}
