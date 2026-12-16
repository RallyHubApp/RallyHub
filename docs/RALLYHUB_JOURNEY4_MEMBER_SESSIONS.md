# Journey 4: Clare member session bookings
Status: private development only. No live cutover, no Spond writes, no real sends, no live checkout.
Use one RallyHub app and its existing roles, master member records, calendar and Club Command Centre. Private Base44 code branch mirrors a pinned live revision. Yellow is the rehearsal surface within RallyHub, not another directory, sign-in or membership database. Yellow must use explicit rehearsal-scoped data and fake services, not simply hide real writes behind a banner.

## Reuse, don't replace
- Recurring schedule and host roster: Club Command Centre / cccActivity recurrence and registration readers.
- Identity: tenant and club scoped ClubMembership → Person; use a verified account link for member access. Do not match on names alone, alter membership status, or copy contact details to book.
- Groups: extend existing SessionInvitationGroup and editor for master-person links and searchable additions/removals, preview, confirm and audit/undo. Inactive records remain empty until verified import. Adding/removing a draft group member does not send anything. Live exceptions/cleanup must not silently cancel paid bookings or widen access.
- Payments, admissions and confirmed receipts: reuse eventRegistration atomicAdmission, verifiedCheckout, confirmationLock, PaymentRecord, existing tenant SumUp credentials and central communications routing. Member booking needs verified account identity and authentic session scope, not the public event email flow; never route a member through a second checkout on refresh or ambiguous provider outcome.
- Notifications: hand off stable keys to Comms Centre/outbox. One batched scheduled scan for due invitations and due offers; dispatch vacancy after the committed cancellation, not via a phone polling loop. Use server-side reconciliation and safely retry only known-unsent notices. Measure actual host/member requests during the pilot.
- Waitlist: reuse existing sporting waitlist concepts but keep event engines unchanged. Core rehearsal reference implements first-in-first-out, expiring protected offers, and payment holds until provider state is reconciled. An unpaid checkout whose provider state is unknown is not a free place. Distinguish an in-app offer queued on cancellation from actual provider delivery. No cutoff or fee-policy assumption is a live setting.
- UI: on Calendar / My Sessions show Invite, Book and pay, Decline, Cancel, Waitlisted, Place offered, or Booked; show booked/capacity and distinguish reserved places; do not show others’ contact details. Host uses CCC roster. Reload affected session on changes or focus; reuse current snapshot, no continuous fast polling.

## Clare first pass
- St Joseph’s Doora-Barefield Monday and Thursday 7pm and 8:30pm are four distinct audiences; cap 18 per session.
- Ennistymon Wednesday 7pm and 8pm are two sessions with one shared audience. Use the union of actual upcoming invite lists after identity dedupe, including invited people from Ennis; neither time has a second roster. Capacities/fees per occurrence remain independent.
- Corofin Wednesdays; Shannon Tuesdays. Clarecastle is out of this phase.
- Only apply confirmed source-to-member matches, queue unmatched records for review, and do not infer rates or booking policy at the other venues.

## Rehearsal and rollout gates
1. Verify and populate one draft group through membership identity, then replicate to remaining groups. No live permissions or notifications.
2. Connect thin Yellow entry points to existing modules. Test logged-in member, ineligible/forwarded link, and host; one eligible member sees only eligible sessions and an Ennistymon member sees both. Test member list removal/addition and recovery.
3. At St Joseph’s: 17 booked, two simultaneous acceptances and one seat, then 18 full; next member goes to waitlist. Cancel one and offer one place in order immediately; test offer decline/expiry, late callback, double click, retry, and paid cancellation without blindly refunding or booking more than 18. Verify a booked receipt only after server-verified payment. Use mock services for repeats and a verified test merchant only if configured and approved.
4. Verify weekly times across clock changes, correct audience and notification dedupe, actual sandbox delivery and request measurements. Demonstrate all three roles on phone and desktop. No duplicate rosters or app tenant.
5. Small opt-in member-area beta on the existing RallyHub accounts, with Spond still authoritative for real bookings. Only after Brian's sign-off choose a single pilot session to cut over. Avoid two booking systems taking places or payments for the same occurrence. Decide offer windows, cancellation/refund policy and alert channel with Brian before launch.


## 16 December follow-through
- For every phase compare two separate authenticated sessions on the exact same Yellow fixture: Super Admin and an ordinary verified test member, not the same admin account twice. Do not use a real club member's identity to write rehearsal bookings.
- Browser harness exercises separate mock identities with desktop admin and mobile members, shared fixture state, focus-triggered revalidation, a fake checkout, server-model confirmation and waitlist intent. It is not a real-login, live SumUp, actual message delivery or production concurrency check; its request count is for the harness only.
- CCC audit: the Activities/Registration planner links the subgroup editor and notification preview to `clubNotifications`, but no handler with that name is tracked in the audited source; production deployment status is unverified. Session notification planning alone sends nothing. Confirm the canonical backend, then connect it to master-person groups without mounting the legacy editor in a second place.
- Eleven automated CCC failures reproduce on the original baseline. The Activities navigation failure asserts old JSX structure; admin list/payment and retry failures include data fixture and contract mismatches. Before classifying those as bugs or as stale tests, verify effective roles, pagination and booking/payment reads at their actual entry points. Do not change production during this stage.
