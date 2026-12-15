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

## Diagnosing a timeout without resending
Search both Base44 logs and Apps Script execution logs for the same
`correlationId` (the immutable attempt ID). Only allowlisted phases,
short error categories and elapsed milliseconds are logged. No mail address,
subject, content, tenant credentials or error body is included. Compare the
Base44 `approved_queued -> claimed -> gateway_request_started` phases with
the gateway's `gateway_request_accepted -> gmail_entering -> gmail_returned
-> gateway_receipt_committed`, then Base44 `base44_receipt_committed`.
`rate_limited_429` and `timeout` are separate categories. An HTTP timeout
never by itself shows whether Gmail was reached, and a missing log is not
proof that it was not reached. A verified `gmail_returned` before an absent
receipt points at the post-contact path; it is not permission to resend.
Older attempts without these correlation markers cannot be retroactively
classified safely. The companion's diagnostics are only available once it
is separately released to the approved Apps Script deployment.

## 16- and 200-recipient capacity gate (synthetic)
Run:

    deno test --cached-only --allow-env=TOURNIVAL_OUTBOUND_WORKER_KEY,FIXTURE_GATEWAY_KEY scripts/tournivalOutboundWorkloadGate.ts

The gate calls the real approval and scheduled worker handlers with an
in-memory entity adapter and fake gateway. It adds one verified synthetic
refund and one pending checkout after the first tick. It injects a Base44
429 before a claim (the next tick resumes), a gateway 524, a provider 429,
a definitive template-compatible daily quota error, and a withdrawal after
approval. It checks every attempt ID for duplicate contact, leaves old and
different-club rows untouched, and checks that withdrawn mail never reaches
the fake sender.

| Results | Separate urgent emails | Approval reads (results only) | Worker reads incl. empty and restart ticks | Peak reads/tick | Urgent sent on tick |
| --- | --- | --- | --- | --- | --- |
| 16 | 2 | 160 | 170 | 19 | 10 |
| 200 | 2 | 2,000 | 1,826 | 19 | 102 |

These are SDK entity-call counts, neither a production measurement nor a
claim that the daily Gmail account quota can handle 200. Two sends per
minute means 8 ticks for 16 or 100 ticks for 200 even with no faults; the
tested paused/resumed queue took longer. Current candidate selection is FIFO
and does not prioritise payments or refunds. The manual per-row approval
path is not safe for a clickburst: it can exceed a 140-read one-minute
budget before the worker starts. Do not approve a 200-recipient batch in a
tight loop, and do not route live payment or refund mail behind a results
blast in this version. Finish a paced/batched approval endpoint, a bounded
priority lane for verified transactional email with fairness to bulk, and
real sender quota/polling measurements before committing to this throughput.
Existing separate transactional auto-dispatch has not been migrated or
capacity-tested by this fixture.

### Follow-up capacity fixes (supersede the FIFO/approval caveat above)
The approved Tournival queue now reserves one slot per tick for verified
payment-required, payment-confirmed or refund-confirmed work and one slot
for general work when both exist. The scheduler tries the urgent one first
and allows either lane to use both slots if the other is empty. This does
not migrate any current automated payment workflow or pretend to support
any payment/refund purpose not already recognised by Tournival eligibility.

Comms Centre can explicitly approve 1–8 reviewed queued rows in a single
request. The server packs ledger, message, recipient and scoped campaign
reads; caches same-event checks for the batch; and still checks every
registration and preference, signs the exact content and sender, and
conditionally writes only that row. The worker reruns preflight before
contact. The batch cannot send, alter the audience, or approve any historical
row that was not selected. Unconfirmed rows must be reloaded and reviewed.

Rerun of the workloads reduced result approval to 48 reads for 16 and
600 for 200 (24 per eight-row fixture batch, versus 160 and 2,000 previously).
Peak worker reads rose from 19 to 20/tick for separate lanes. Both 16 and
200 runs delivered the newly approved urgent items on ticks 2 and 4 rather
than 10/102; an injected Base44 429 prevented tick 3 from claiming a job.
Bulk got a slot in the same tick when both lanes had ready work. There were
no duplicate sends, old queue sweep or cross-club contacts. These are mock SDK
counts, not per-minute production credit/quota proof. Do not hammer consecutive
approval batches. One reviewed approval batch plus one worker tick/minute
would sum to up to 44 observed fixture reads before unrelated app traffic,
slower-path reads and retries. The two-slot worker still has ~8/100 tick
no-fault completion projections for 16/200 bulk recipients with no competing
urgent work; it is not an instantaneous broadcast service.
