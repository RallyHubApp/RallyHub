# Tournival Comms Centre operator delivery worker

This private code change contains no enabled schedule, tenant configuration changes,
production rows, recipient sends or sender credential changes. Historical queued
rows are not approval. Nothing should be migrated into approved state by status.

## Activation gate
1. Keep the existing, independently authorised club Gmail deployment; do not
   borrow RallyHub's shared Gmail connector. Verify effective sender in the
   tenant's Sent mailbox. Deploy the companion gateway correlation echo under
   the existing club account as a separate approved operation. Existing
   callers do not require or depend on the correlation echo.
2. In an isolated tenant/staging, set a randomly generated >=32-character
   TOURNIVAL_OUTBOUND_WORKER_KEY. Keep it in secrets. Install a protected
   scheduled invocation for that tenant/club only (POST communicationsEngine,
   action run_approved_tournival_outbound, explicit tenantId and clubId, and
   x-tournival-worker-key header from secrets). Never log or put the key in
   browser code, workflow exports, entities or chat. Configure the schedule
   not to overlap; CAS prevents duplicate claims even if it does. Verify the
   host can provide the header and that the actual HTTP gateway time budget
   accommodates two 9-second sends plus ledger work; otherwise reduce batch to
   one before activation. Do not enable production until scheduler and provider
   are live-verified using a protected test destination.
3. Approve only the reviewed Comms Centre attempt. Approval persists in the
   queued ledger plus signed snapshot; no provider call holds the browser
   open. Each worker invocation may claim and submit at most two attempts,
   oldest approval first, and validates scope/recipient/eligibility/suppression
   before submission. A sent row records its provider and a matching request
   receipt. That is provider acceptance, not proof of inbox delivery.
4. Unknown outcomes remain sending and are never automatically retried; check
   the exact provider execution and Sent mailbox before any separately approved
   recovery. A process crash after claim can leave an unsent job uncertain on
   purpose. Daily quota rejection is a distinct confirmed failure; wait for
   reset and reapprove through the usual controlled path. Rotate the key only
   after outstanding approvals are resolved (old signatures will fail).

Known boundaries: manual operator approvals only; pre-existing transactional
auto-dispatch and non-Tournival campaigns are outside this slice. No scheduler
has been installed. The current bounded campaign scope lists up to 500 club
campaigns; if a club approaches that, add supported indexed pagination before
enabling for that club. The synthetic gate does not prove real Base44 CAS,
gateway receipt behavior, or permissions; validate all in an isolated tenant.

## Stage before enabling
Run the two Node gates (scripts/tournivalOutboundWorkerGate.mjs and scripts/tournivalAppsScriptReceiptGate.mjs) and the actual scheduled-handler gate:

    deno test --cached-only --allow-env=TOURNIVAL_OUTBOUND_WORKER_KEY,FIXTURE_GATEWAY_KEY scripts/tournivalOutboundSchedulerGate.ts

The latter uses synthetic Base44 entities and intercepted fetch. It verifies
authorization, activation on an approved row only, club isolation, the two-row
cap, and no retry of a dropped after-contact response on subsequent ticks.
Campaign, event, check-in scan, and suppression reads are shared within a tick,
not across ticks; individual eligibility, endpoint preferences and CAS are
still checked. Start at one protected invocation per minute with no overlap,
then measure actual Base44 reads/429 during normal activity before any change.

The companion gateway reserves the stable attempt id under a script lock
before contacting Gmail and persists exact acceptance after Gmail returns.
An authenticated, read-only POST with operation=receipt and the original
correlationId returns exact receipt status. Only a matching accepted response
confirms handoff. Uncertain and not_found never authorize an automatic resend.
Properties contain status/time only; monitor quotas and do not prune keys
before a verified permanent no-replay policy or durable replacement store.

Stage with an isolated app/tenant, its own test gateway deployment and consented
test destination. Verify the scheduler can inject the secret header and invoke
the function, then observe two real scheduled ticks, a matching receipt and
the correct mailbox's Sent item; simulate cutting the HTTP response and
show the same approved job is not sent again. Do not enable in production
until that gate passes. No RallyHub shared/default Gmail connector is enabled.
