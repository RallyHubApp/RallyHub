// Confirmed preview-only records must never be published, even if a stale
// database record is accidentally marked public. Remove an entry only after
// an explicit publication approval and a successful data review.
const heldSlugs=new Set(['brian-moore-coach-test']);
const hiddenVisibility=new Set(['private','preview_only','preview-only','hidden','test','draft']);
const hiddenStatus=new Set(['archived','rejected','hidden','draft','test','preview_only']);
const normal=value=>String(value??'').trim().toLowerCase();
export function publicDirectorySlugAllowed(slug){
 return typeof slug==='string'&&!!slug.trim()&&!heldSlugs.has(normal(slug));
}
export function publicDirectoryListingAllowed(listing){
 return !!listing&&publicDirectorySlugAllowed(listing.slug)&&
  !hiddenVisibility.has(normal(listing.visibility))&&!hiddenStatus.has(normal(listing.status))&&
  listing.is_test!==true&&listing.isTest!==true&&listing.previewOnly!==true;
}
