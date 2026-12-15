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

## Standard Event confirmation: first registered Centre dry-run integration

The private integration combines the existing facts resolver and shared Centre
contract. It registers exactly the normal Event booking-confirmed purpose in a
synthetic harness only. A trusted synthetic confirmation transition must match
the original free/paid business version and authoritative confirmed timestamp,
exact tenant and club, and the original verified SumUp payment when applicable.
The resolver derives exactly one participant. Organiser notices, taster aliases
and refunds are not this pilot. It uses the approved same-scope template,
active Brand Kit, approved merge fields and venue CTA origin, rendered using
the shared Centre brand shell. Synthetic addresses use .invalid.

The pilot verifies reservation and persistence against mock implementations
of the existing Tournament atomic communications reservation and existing
Campaign, Message, Recipient, DeliveryAttempt and Event shapes. The namespaced
original key cannot be reserved twice. A partial write retains the reservation
and holds the job, and an unreviewed/ambiguous historic send holds without a
reservation or retry. Projected attempt rows have a synthetic hold marker;
there is no dispatcher. No new persistent tables/RLS were created.

Production is explicitly legacy-only while disabled: no Centre parking, no
shadow write, no dual routing, no transport and no changes to the current
eventRegistration or paymentGatewayWebhook booking-confirmation paths. No
deploy was made. Before a live cutover, establish a real authenticated
transition/reservation in staging, review real template/Brand Kit and a
dedicated sender, prove matching receipts and 429/timeout handling, and use
one owner for the exact source occurrence across free self-service, admin
approval and the verified SumUp paths. Legacy notices and unverified prior
attempts must not be replayed.

Gate: deno test --cached-only scripts/standardEventConfirmationPilotGate.ts.
Covers legacy-only decision, paid/free branded projection, one recipient,
deduplication and partial-write behavior, scope/CTA/approval rejection,
and legacy uncertainty. Synthetic passes do not prove Base44 platform CAS
or sender operation.

### Isolated hosted QA evidence, 15 December 2026

- Dedicated Base44 QA app (not any RallyHub tenant): hosted HTTP returned
  all three integrated Standard Event cases as passing, correlation
  event-qa-a118a920-eea2-4a10-8092-33a397fcc22d. It used the real Centre
  contract/pilot code with an in-memory repository and no transport.
- A separate isolated synthetic fixture verified actual Base44 SDK filter and
  CAS behavior: four competing reservation updates yielded one winner
  [0,0,1,0]; wrong-scope update yielded zero; four competing approved-to-sending
  updates yielded one winner [0,1,0,0]. The stored array contained one key,
  state was sending, and the fixture row was deleted. An independent query
  found zero rows. Hosted correlation
  event-cas-qa-7c3c866d-f46b-4593-8234-d6f833a5fc2f matched the Base44 log;
  the temporary mutating test function was removed after verification.
- These are distinct proofs: hosted synthetic workflow semantics and a real
  Base44 CAS predicate on a blank synthetic entity. No standard Event
  production trigger, live ledger, sender, provider credential, mail, rate
  budget or full staged cutover was exercised.
