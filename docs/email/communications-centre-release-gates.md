# Communications Centre release handoff

The private contract, sender policy, queue and module context specimens do not
make any unreviewed route live. Existing routing remains the sole production
path until each cutover below is approved and replaces, never duplicates, its
old path. Keep source/host UX in its module and route template, merge keys,
CTA, preview, Branding, sender, audit and approval decisions to the Centre.

## Evidence and bounds

| Slice | Verified privately | Still required before activation |
| --- | --- | --- |
| Standard Event normal confirmation | Verified synthetic paid/free transitions, exact branded one-person projection, legacy hold, concurrent reservation/partial failure; hosted QA without sender, separate real synthetic Base44 CAS | Verify one trusted persisted transition/caller boundary for free, admin and SumUp to the same original; establish exclusive no-dual-send cutover and exact template/sender in isolated tenant. Keep taster/organiser/refund separate. |
| Directory welcome | Verified platform-only scope, review against exact approved template and Brand Kit, source-bound CTA, independent sender identity, stale review and historical replay rejection, one reservation in fixture | Verify actual Directory access grant occurrence and scoped recipient; verify current approved version and RallyHub mailbox with owned QA; migrate one exact welcome workflow only. Category drafts/other purposes remain held. |
| Tenant Tournival Comms | Approved selections (up to 8), durable attempt reservation, priority/fair lane, fake transport in 16/200 plus 429, exact receipt and suppression/tenant gates | Dedicated club mailbox effective identity plus protected scheduler-to-worker authority, correlate real test receipts and measure ordinary Base44 and provider usage. Existing separate automated transactions are not yet moved. |
| Member, Guest/Session Bookings, Interclub, King of the Court and other modules | Read-only facts/proposed host context or known legacy bypass inventory, not all wired | Inventory exact triggers, brand/CTA templates, approvals, privacy scope, dedupe and send/hold behavior per purpose. No blanket “all templates implemented” claim. |

## Staged release checks

1. Confirm exact app/workspace ownership, private stage, synthetic subjects/
   addresses, distinct resource IDs, and no existing workflow/route conflict.
   Check allowed plan usage; no quota top-up, purchase, provider OAuth or old
   data access as a setup shortcut.
2. Run the synthetic gate locally/private: standard Event and Directory
   fixtures, deny-bypass audit, exact sender proof in platform and tenant
   scopes, original reservation replay, refunds/payment priority, 16/200
   capacity, 429/timeout, plain vs exact receipt, and after-contact hold.
3. Prove an authenticated native hosted trigger without sending mail. Base44
   rejects 1-minute recurrence at Create (422 INTERVAL_TOO_SHORT). Dedicated
   TanStack QA scheduled a real tick but its Deno function app-relative path
   failed HTTP 404 in invoke_server_route; the run recorded 0.1 credits and
   the workflow was archived. Vite Tournival Isolated UAT native
   invoke_backend_function definition validates read-only; it was not run
   because included-credit/no-charge entitlement cannot be proven from
   accessible read-only metadata. Bounded two-tick smoke fixture must log two
   matching run/receipt IDs and be archived/disposed afterwards. No 5-minute
   × two-send cadence is proposed as the 200-recipient production solution.
4. For real tests, keep actual no-cross-sender containment, validate workflow
   origin server-side (body fixture strings never grant authority), verify
   eligibility and suppression from authoritative current records immediately
   before claiming, correlate exact provider receipt to exact ledger attempt,
   and explicitly verify selected-account Sent, rejecting duplicate/retried
   ambiguous sends. Use only a separately authorised stage-owned sink.
5. Measure ordinary traffic and per-sender quota/429/Retry-After with existing
   operations. Explore an event wake after an approved batch, one coalesced
   tenant lease, bounded transactional/broadcast batches, and 5-minute
   scheduler only for reconciliation. Do not promise 200-recipient latency
   based on synthetic per-tick counts or consume unapproved workflow credits.
6. Verify host view shows approved/queued/sent/held truthfully. Cut over
   each exact source/purpose from legacy to Centre in a single controlled
   change, with rollback that leaves uncertain attempts on hold and never
   sends new copies across both paths. Record known remaining drafts or legacy
   scopes and any approved connector/account resolution. Verify after release.

## Membership standing approval and worker admission prototypes

Only membership_paid_welcome is a candidate for standing permission in the
member module. The exact current, owner-approved workflow, scoped template,
active Brand Kit, and approved tenant club_comms sender/account fingerprint
must match. It needs a server-verified original pending-to-paid transition,
fresh nonce and unchanged approved membership/application/recipient/payment
proof: exact checkout, SumUp transaction, amount in euro minor units and
currency. A previously verified mobile flow is eligible only when its server
actually verified the provider and committed that same new transition; a
mobile return URL, existing paid page, ordinary reconciliation scan, imported
paid record, historical record or newly regenerated nonce is not proof.
Require the transition after the approved cutover timestamp and verify its
issuance/freshness window. Receipt uncertainty, prior legacy dispatch, changed
scope, inactive approval, refunds or failed lookups hold. The original
payment-ledger ID is the stable occurrence across callback retries, different
webhook/mobile nonces and editing the template. The canonical atomic queue
reservation must still claim it before writes. No webhook/mobile caller was
changed and all production Membership paths remain legacy-only; no shadow row
or parallel send. Guests, session bookings and membership reminders remain
separate. Imported immutable old-Contract fixtures deliberately prove their
then-current legacy gating, not a second production implementation.

The approved-batch wake prototype depends only on a trusted committed-batch
grant, scoped queue lookup, and a handoff adapter, never a gateway. It checks
bounded approved attempts and the existing fair priority lanes, holds one
process-local lease per exact tenant/club and admits at most two attempts.
One stale/unverified or cross-scope result fails closed. A watchdog aborts
admission; it cannot safely reclaim a lease while a worker is still running.
No asynchronous expiry steal, raw caller-selected attempts, provider actions
or active routes are implemented. The process-local lease is not a production
multi-instance lock; a real implementation needs durable fencing, expiry
and recovery semantics that do not overlap an unsettled worker, plus scoped
and shared backpressure measured during normal operation. Bounded native
Workflow recurrence remains the recovery fallback, not the broadcast pump.

## Current-core Membership and guest follow-up harness

The current Centre harness now registers two synthetic tenant sources:
membership_paid_welcome with fresh standing approval and guest_session_followup
with manual operator review only. The older frozen-core tests remain only a
regression baseline. Both use authoritative scoped facts, active same-club
branding, suppression checks and existing club_comms transport purpose. The
pure harness separately verifies the effective mailbox and pins the route ID,
version and account in the exact snapshot. It uses no existing live provider
or sender credential. Guest follow-up binds the exact attendance, booking,
session and approved canonical template fingerprint (not the duplicate),
plus server-resolved booking link. Sender or CTA changes require review
again. No caller CC, unapproved stand-in or automatic guest send. Old legacy
keys are reconciled on the exact guest session/booking or original Membership
payment, never inferred from queue status.

Synthetic dispatch can confirm an exact matching receipt after one claim,
but leaves a wrong receipt uncertain and never releases the claim for an
automatic retry. This is not a real mailbox receipt. Both module callsites
remain legacy-only, no shadow writes. Membership return-page/old payment
context does not automatically email; the new adapter needs the authenticated
transition original. The guest fixture uses explicitly approved synthetic
merge/CTA placement rather than assuming anything about real stored templates.

### Concrete gate to verify a locked sender and real test receipt

1. Obtain explicit authority for one controlled QA test using an isolated
   tenant, a consented test inbox and dedicated approved tenant sender.
   Verify the effective provider account through a trusted provider identity
   check, not an address label entered into a config row. Record the exact
   tenant+club, purpose, route ID/revision, account fingerprint, template
   revision and Brand Kit approval. Directory uses a separate platform-only
   route and is not part of this tenant test.
2. Stage the consented fixture only. Verify the approved template/recipient
   and that two worker attempts produce one atomic claim. For the one claimed
   attempt, require provider acceptance with its actual, matching stable
   attempt correlation ID, confirm it in the correct sender's Sent (and the
   owned test inbox if appropriate), then verify the exact ledger receipt and
   audit event together. Use a separate synthetic/mocked ambiguity drill to
   show an unknown receipt never automatically resends. Do not retry a live
   ambiguous test automatically or infer non-delivery from missing Sent.
3. No new OAuth, working gateway call, live sender test, workflow activation
   or credit usage has been approved by this fixture. Keep actual application
   cutover off until the sender receipt, source auth and exclusive routing
   gates are independently green. If a hosted Vite test is separately
   approved, keep its synthetic workflow/credits within the agreed allowance
   and archive/delete only its namespaced resources when done.
