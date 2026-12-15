# Communications Centre: move delivery, retain business meaning

This is a private migration plan. No runtime entry point is changed by the
first slice. No historical payments, refunds or emails will be replayed.

## Contracts and boundaries

Centre accepts a scoped source reference and named purpose, channel and mode
alongside a separately authenticated principal. Adapters resolve authoritative
records, exact recipients, plain merge facts and legitimate CTA facts. They
do not select sender identity, write HTML, approve a draft, queue or dispatch.
The Centre resolves the current approved Brand Kit/template and renders the
message. A trained operator approves the exact manual recipient/message
snapshot; automatic transactional enqueue is purpose-allowlisted and tied to a
fresh winning business transition. Provider submission is an approved attempt
only and returns independently auditable acceptance. No acceptance or
guaranteed rejection means keep the old attempt held; no replay.

## First slice: standard Events, participant booking confirmation only

`base44/shared/standardEventCommsFacts.mjs`: resolves a scoped standard event
registration, active booking and exact verified paid SumUp ledger, or a confirmed
zero-fee booking. Taster confirmation keeps its current approved-template purpose
alias. Ignores supplied sender/address/HTML; supplies recorded attendee name,
contact, payment fact, event, date, place, time and map facts. It returns a stable
business version across webhook/manual callers; merely resolving old records is
never an enqueue approval. Existing host copies are separate operational
communications in `eventRegistration/delivery.ts`, while the webhook copy uses
its own notice path. The slice counts intended host copies diagnostically but
never forwards addresses or sends them as participant CC. Keep existing host
delivery untouched until its exact separate purpose and policy are designed.

Candidate call sites after Centre contract approval: confirmed zero-fee and
explicitly verified paid branches in `eventRegistration/entry.ts`, plus
the winning capacity/booking confirmation claim in
`paymentGatewayWebhook/entry.ts`. Preserve the existing use of a winning
confirmation claim. Never invoke both old and new participant policies for the
same fresh transaction. Add a scoped feature gate with shadow **resolve-only**
first; rehearse exact deferred queue acceptance and source dedupe. Leave
manual event follow-ups, renewals/rebook transfers, pending payment links,
waitlist applications, refunds and historical rows on their existing behavior.

## Prepared (never invoked) follow-on facts

`base44/shared/sessionMembershipCommsFacts.mjs` now models only the paid
membership welcome and the guest booking confirmation for paid, cash-due,
cash-paid and zero-fee cases. It uses scoped real entity names and existing
membership template fields. A guest is not a member, and payment/refund cases
with partial/refunded history fail closed pending explicit policy review.
`session_booking_guest` is the current editor/template identifier, not evidence
that a canonical approved tenant template and required merge schema exist;
validate and approve that record before activation. These context-only paths
are not called from any booking, payment or webhook.

## Subsequent adapters

| Source | Authoritative context | Keep distinct / prove first |
|---|---|---|
| Membership application and payment | Tenant/club MembershipApplication, ClubAccessRequest, MembershipApplicationConfig, linked ClubMembership and verified membership PaymentRecord; original season, contact, paid/free state, trusted invite or checkout URL | Application-submitted and admin/internal heads-up are separate purposes/recipients. Approval and invitation precede a paid confirmation. Payment failure cannot imply membership confirmed. Preserve joining-venue host policy and separate notifications, blocked/no-send flags, and standalone membership record verification's current no-email behavior. |
| Guest bookings and payment | Scoped GuestSessionBooking, matching session and host assignment, valid contact, method/amount and exact payment evidence | Keep SumUp, cash-due, free and membership pathways distinct. Approval/confirmation, waitlist, alternate-session reminder, acceptance, and guest/member follow-up are separate purposes. Preserve trusted link and intentional manual send/confirmation controls. Audit legacy guest entries accepting partial/refunded status before migration; no brute replay. Host and admin should not inherit the participant's payment link. |
| Standard event payment links, follow-ups and refunds | Original scoped registration, exact winning hold/transfer/promotion, checkout belonging to it, confirmed refund ledger and provider proof where applicable | Follow-ups are reviewed, never unconditional. Old standard Events refund operation does not send an email; do not silently add an automatic send on old or new refunds. A new approved business policy can introduce a distinct reviewed refund purpose later. |
| Other Tournival and competitions | Existing event-specific facts and scope | Preserve approved templates, player/host permissions, court roles, stand-alone trials, current replay holds and uncertain original attempts. No duplicate copy of the canonical communications orchestration. |

## Staged release conditions

1. Synthetic source checks, then authenticated isolated Centre rehearsal with
   synthetic inbox and isolated provider. Thin slice only; no auto resend.
2. Assert one approved snapshot/attempt for two source paths on the same paid
   booking, correct branded rendering, no hidden markers or supplier fallbacks;
   intentional zero fee, wrong-club, unverified, previously refunded, removed and
   duplicate cases. Check separate host pre-existing behavior is unchanged.
3. Exercise definite pre-send rejection, provider timeout/unknown, duplicate
   worker start and provider-accepted receipt. A payment remains saved if mail
   is not queued or dispatched. Provide accurate pending/delivered status.
4. Switch only future transactional triggers with a clear rollback and no
   backfill. Disable one old branch per migrated purpose; do not trigger it on
   a failed provider attempt. Unknown original outcomes require proof, not a
   retry triggered by rollback.

## Stage-by-stage inventory and guest follow-up pin

`base44/shared/clubCommsWorkflowInventory.mjs` distinguishes 22 purpose
lanes, including guest enquiry/approval (GuestBookingRequest) versus a
reserved guest/member session (GuestSessionBooking). Host, organiser and
applicant are separate audiences. Values like automatic_candidate describe
existing intent, not approval of any automatic Centre policy or replay.

* Guest enquiry receipt/pending-admin/participant approval already have local
  sends. Venue approval variants for Clarecastle, Shannon, Corofin and
  Ennistymon are draft; current code can fall back to local wording.
  Legacy editor cards (guest_approved, guest_pending_admin, session_private_invite,
  session_booking_guest, session_booking_host, session_refund) are not canonical
  tenant template records. Separate paid booking proof and actual secure link
  issuance are prerequisites for any payment-needed migration.
* Alternative-session offer has a draft template. The reminder has local
  reviewed copy. Acceptance moves the booking and invokes current
  confirmation behavior; it is not an approval to notify old books.
  Cancellation/retraction and Spond waiting-list status do not themselves
  authorise a new outgoing notice. Generic event/club waiting-list mail is
  a distinct audience and not a substitute.
* Existing guest after-session send is manual selected-only; attendance must
  be marked attended. The new read-only adapter does not accept caller CC,
  emergency contacts, health information, or automatic mode. Centre must
  revalidate suppression, approved recipient list and the old delivery key
  guest_session_followup:{tenant}:{session}:{booking} before any new attempt.
* As checked read-only on 15 Dec 2026, tenant-wide Clare approved
  guest_session_followup records 6ad120917b002c4cfc5d176b (approval time
  2026-10-15 18:51:03.281Z) and 6ad1114fbfa5ab61cacbde30 (version label
  2026-10-15-owner-approved; approval time not populated) are byte-identical
  in subject, plain body, HTML including both button targets, rendered
  Brand Kit reference, and override metadata. The existing caller chooses
  first approved by updated date; neither ordering nor a version label is a
  safe permanent selection. For a future reviewed Clare integration, pin
  the first (timestamped) record AND the exact duplicate, scoped to this
  tenant with approvedFingerprint
  c125fd445398543db56d8d25fec1c049de5b03b106be7974424d06d49b72568f.
  The pure resolver refuses changes to either approved copy, CTAs, Brand Kit
  reference, scope, coverage, or status even if both copies changed together.
  Verify the referenced Brand Kit is still active and reviewed in the Centre;
  no template/brand was edited and no production pin was added.
* Membership stored approved: received, admin_received, invitation,
  payment_reminder, paid_welcome, venue_host_activated. The webhook
  payment-failed message is local copy without a verified approved template
  of that distinct purpose; a failed payment cannot be rendered as welcome or
  as a reminder without the existing permission and purpose. Keep the
  configured venue host and administrator routes separate from applicant.
  Paid welcome, receipt/admin alert and manual payment reminder
  have fact resolvers. Invites and reminders must reuse the trusted one-use link
  issuance without reading/accepting an operator-entered URL. No historic
  membership or booking notice backfill.

The resolvers additionally prepare scoped membership receipt, administrative
alert, manually reviewed payment-reminder facts and guest approval with exact
linked active session facts. They surface typed references for a trusted link
resolver, not private links or send-ready output. Unapproved venue copy remains
blocked. Other lanes need purpose-specific template/recipient gates before
runtime migration. No runtime entry point is wired.

### Isolated guest follow-up and welcome against 47edba5

`tests/comms-membership-guest-centre-gate.ts` runs in Deno with network denied. Its two test-only core imports are exact snapshots from the worker's `47edba5fa6abcdff0114c9e896ac01e2dd5c2ae9`; they are not app/backend resources. It composes the actual factual resolvers with synthetic exact-scope operator, template, active Brand Kit, renderer and reservation dependencies.

- Guest follow-up binds the exact attendance, booking and session; an absent guest, changed duplicate, inactive Brand Kit, or cross-club operator fails. A historical known-attempt fixture suppresses a replay using the exact legacy occurrence reference; an uncertain record stays held. Five simultaneous requests for one reviewed notice produce one in-memory reservation.
- Paid membership welcome binds the approved application, club membership/person, season and full paid SumUp ledger. A refund or wrong payment occurrence blocks; changing the approved Brand Kit version requires fresh review; a draft template blocks. Five simultaneous requests produce one in-memory reservation.
- Both require reviewed operator approval under this core; `membership_paid_welcome` is not currently a named standing workflow and guest follow-up is intentionally manual. Do not silently add an automatic or manual parallel welcome button to the existing live automatic workflow. Preserve welcome semantics only through a separately tested and approved mapping from the exact winning paid transition and a conservative historical duplicate check. Guest mode must retain explicit selection.
- These tests use no real data, queue, provider or delivery. Still required before switching either lane: production-equivalent recipient/scope authorization, canonical renderer and resolver plus verified Brand Kit version, validation of guest CTA provenance, actual persistent single-reservation retries after process interruption, consent and legacy delivery evidence, synthetic gateway receipt/concurrency gate, and separate cutover sign-off. Neither lane is wired to runtime.
