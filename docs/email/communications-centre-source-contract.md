# Communications Centre source contract

This private integration foundation does not enable a live adapter, sender,
scheduler or template and does not silently disable existing operational
routes. A legacy path in the inventory is held for explicit migration, not
represented as compliant. New paths cannot add a direct transport bypass.

## Ownership and use

- In the existing host screen, the module passes source module, purpose,
  record ID, occurrence ID, scope and channel only. Use the existing Centre
  preview/review controls; no second composer. The source supplies verified
  facts via ScopedSourceFactsAdapter: recipient identity, plain merge values,
  configured CTA facts and eligibility from canonical records.
- Build the principal from verified server context, never a request body.
  Clubs and tenants must match exactly. Platform scope is separate and
  requires independently authorised context; a platform sender is not a
  fallback for a tenant.
- The Centre resolves the current approved template and Brand Kit, validates
  explicitly approved merge keys and HTTPS CTA origins, uses the canonical
  escaping/rendering code, and handles sender routing, approval, queue and
  audit. Clients cannot provide addresses, sender, raw HTML/MIME or consent
  overrides. Review must match the exact recipient, template/brand version,
  subject, text and HTML; a mismatch requires preview again.
- Enqueue never contacts a provider. Persist using existing
  CommunicationCampaign/Message/Recipient/DeliveryAttempt/Event records.
  The production repository must reserve the original idempotency key before
  writes and retain that reservation after ambiguous failures. No schema/RLS
  widening, parallel queue, or automatic fallback.
- CentreDispatcher is a server-only seam for the scheduler. It takes ledger
  attempt ID and exact scope only, rechecks approval/eligibility and requires
  a successful CAS before sending via the approved tenant route. It needs a
  matching receipt. A failed or uncertain provider call never resets the
  claim. The existing Tournival worker is the concrete transport candidate;
  integrations must wire the neutral seam to a canonical repository and
  verify it in isolation. WhatsApp is manual preparation/handoff only.

## Approval rules

- Manual: reminders, results, blasts and ad-hoc messages require explicit
  operator approval of the current rendered snapshot. Having an approved
  template is not permission to send; neither is an old queued row.
- Standing: only named purposes attached to a verified new operational event
  may be pre-approved, such as a new verified payment, refund or supported
  booking/registration event. The Centre must verify the authorised workflow,
  exact event and scope; a source adapter must verify recipient/eligibility.
  A candidate purpose in the contract is not active until explicitly wired.
  No backfill, manual resend, old queue sweep, broadcast or WhatsApp.
- Migration must either prove a genuinely new occurrence (clear_new), mark
  already-accounted-for as duplicate, or hold when prior delivery is
  uncertain/unreviewed. Never infer unsent from absence of mail or old queue
  error. A migrated source and legacy transport must not run in parallel for
  the same occurrence. Immutable source occurrence + scoped recipient ID
  are the identity; do not vary it by email address, template version, retry
  time, batch ID or change of number of recipients.

## Gates

- npm run test:communications-boundary inventories and freezes old direct
  transport/API call/import lines across sources and copied router files.
  New/changed bypasses fail; removing a legacy call passes. An inventoried
  legacy path is technical debt and prohibited to reuse for new development.
  The static gate does not replace code review of indirect/external routes.
- deno test --cached-only scripts/communicationsCentreContractGate.ts checks
  scoped manual review, raw input rejection, brand and CTA changes, standing
  approval, historical holds, duplicate reservations and dispatch ambiguity.
- Prior to each cutover: separately test full host preview with correct
  branding and CTA, scoped consent/eligibility, exact sender/receipt, concurrent
  claims, 429/timeout, and migration controls on old attempts. Do not mix
  legacy and new paths; keep uncertain records reserved.
