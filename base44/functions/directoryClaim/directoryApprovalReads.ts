type Store = { filter(query: any, sort?: string, limit?: number): Promise<any[]> };

export async function pendingDirectoryApprovals(entities: { DirectoryClaim: Store; DirectoryListingRequest: Store; DirectoryClaimInvitation?: Store }, includeInvitations = false) {
  const [claims, listingRequests] = await Promise.all([
    entities.DirectoryClaim.filter({ status: 'pending' }, '-created_date', 300),
    entities.DirectoryListingRequest.filter({ status: 'pending' }, '-created_date', 300),
  ]);
  const pending = { claims: claims || [], listingRequests: listingRequests || [] };
  if (!includeInvitations) return pending;
  const listingSlugs = [...new Set(pending.claims.map(row => row.listing_slug).filter(Boolean))];
  const invitations = listingSlugs.length && entities.DirectoryClaimInvitation
    ? await entities.DirectoryClaimInvitation.filter({ listing_slug: { $in: listingSlugs } }, '-created_date', 300)
    : [];
  return { ...pending, invitations: invitations || [] };
}
