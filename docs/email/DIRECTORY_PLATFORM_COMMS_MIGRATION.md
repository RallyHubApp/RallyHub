# Directory on the shared Communications Centre
Private migration contract. This change adds no active mail route and does not change authorisations or send data.

## Current outbound entry points
| Path | Workflows | Migration gate |
|---|---|---|
| directoryClaim | Initial and prepared/resend claims, invited editors, category/supplier invitations, access-approved welcome, admin notices and bulk broadcasts | Coaching claim and generic welcome have corresponding approved platform templates. Generic claim, editor, broadcast and category-specific variants need an exact approved template; keep legacy gates. Keep test_clare_mail_gateway outside Directory mail. |
| directoryListingProfile | complete_guided_setup, category-specific profile-completed notices | Coaching completion template approved; other categories require exact platform approval. Keep the existing listing-completion/recipient access gate. |
| directoryContactAction | Public coaching and other enquiries | Draft library purpose is not approved; keep existing rollout, source recipient and enquiry dedup gates. |
| directoryGovernance | Directory player update campaigns | Keep live opt-in, suppression, maximum batch, recipient-scoped preference URLs and dedup. Do not equate any campaign with approved quarterly review without an exact matching approved template and preview. |

Directory modules above currently have separate routers even where they use platform:directory. The Directory Listing Edit page already links to platform Comms Centre, including some draft purposes. A navigation link is not send approval. At the observed snapshot the approved platform purposes were directory_claim_coaching, directory_welcome, directory_coaching_profile_completed and directory_quarterly_review; still recheck the published approved version at runtime.

## Shared contract integration
Use true server-authorised platform scope, not a string or dummy tenant named platform; Directory is a module and directory is the transport purpose, independent from template purpose. Browser URL/body is not recipient or scope provenance; bind each to a registered source workflow. The pure adapter takes trusted, normalised projections: e.g. map EmailTransportConfig.scope_type to owner_scope, and derive verified_account from the platform Gmail grant (never from expected_connected_account). Use the existing RallyHub Gmail grant and approved platform brand, fail closed with no club sender or Apps Script fallback. Connect no new OAuth account for this.

/directory link values must be server-generated or server-resolved for the selected listing and recipient. Compare to the authoritative destination, not just the origin. Do not put invitation or preferences tokens in logs or in the stable delivery key. Use the existing durable workflow occurrence and canonical recipient when migrating old attempt keys; the specimen key includes intended occurrence (not template version or fresh invite token), so edits/retries do not become new recipient attempts. Exact supervised resend must create a separately authorised occurrence only after reconciling prior provider acceptance. Version/brand in previews must be pinned for the chosen audience and revalidated against live opt-in/suppression immediately before dispatch. Store provider acceptance separately from confirmed inbox delivery.

The new pure checks do not prove deployed audience resolvers, permissions, CTA HTML placement, queue atomicity, unsubscribe delivery or Gmail routing. Before activating, use approved synthetic fixtures across the common worker and confirm Ready/blocked reasons in Comms Centre; compare source and destination for each CTA variant incl. quarterly preferences, exact real published rollout configuration, recipient dedup with concurrent claims, platform grant verification and failure after acceptance. No production mail in a rehearsal.

## Registered Directory welcome dry run

The first Directory scope is access-approved generic welcome only, explicitly
operator-reviewed. A trusted synthetic access occurrence supplies one eligible
recipient and the authoritative manage-listing URL. Approved dotted merge
keys and the required manage-listing link are rendered with the shared
RallyHub shell. The Centre distinguishes template purpose directory_welcome
from the existing platform transport purpose directory. The private fixture
requires independent exact effective Gmail identity and pins account, route,
revision and template/Brand Kit in approval; changing the sender invalidates
review. Only placeholder-free platform scope is accepted. No tenant sender,
unverified identity, draft, guessed recipient or legacy fallback is used by
the new route. Old/unknown delivery lineage returns duplicate/held rather than
replay, and concurrent calls reserve one synthetic original snapshot.

No Directory entry point or connector changed. Production remains legacy-only,
without shadow write/parallel dispatch. The fixture uses an in-memory
repository, synthetic .invalid email addresses and no provider contact; real
Directory dataset, source approval, recipient resolution and account identity
still require isolated verification before cutover. Coaching and quarterly
purposes are inventoried, not enabled by this welcome slice.
