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
