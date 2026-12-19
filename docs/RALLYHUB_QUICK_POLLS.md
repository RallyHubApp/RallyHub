# RallyHub Quick Polls
Introduced 19 December at Brian's request. Direction: a modular RallyHub capability, not a Clare Pickleball or Spond-only implementation. Related requirements live in Journey 4.

## Member and manager workflow
- A manager drafts one question and two to twelve distinct choices, chooses one or multiple selections, results visibility, and an optional deadline, then explicitly opens the poll. The audience is snapshotted from verified club membership or eligible invitees to the linked occurrence. Closing manually or reaching the deadline stops edits.
- A member can answer, change or withdraw one ballot while open; they cannot create multiple votes. It's a poll, not a booking, invitation response, fee or permission change. The UI shows totals and never names or other individual ballots. It is not described as an anonymous election: a private account-linked ballot is necessary for vote changes and anti-duplication.
- The same reusable panel serves an activity and the existing Comms Centre club poll tab when its server transport is enabled. Existing advanced poll forms and records are left in place. Polls do not send external notifications in Yellow.

## Architecture and release gates
The neutral poll module uses the existing CommunicationPoll concepts for tenant, club, source, status, questions and results. Its adapter authenticates the current tenant/club and manager or member, then verifies source and current eligibility again in the write transaction. Scope and role do not come from user input. A forwarded reference confers no membership. The domain has no sport, brand, venue or Clare constants, and can accept additional authorised source adapters without changing the vote model. Existing Journey 4 sessions inherit tenant, club and occurrence from verified scope; sport-specific competition handoff is a separate adapter. A same-ID club in another sport tenant and a different club in the same tenant were tested as separate scopes.

Current validation uses Yellow code with a durable private test database and independently scoped browser roles. The hosted Base44 binding is still gated; reconcile quick polls with the existing managed poll/response records and verified hosted storage before enabling existing tabs for real members. Do not mount a duplicate table or bypass Comms Centre. Optional features for later parity are aggregate notification preferences, explicit abstentions where requested, audit export rules, full survey types, and result points of access for an ordinary club member outside an event.

Interaction references: [Spond group polls](https://help.spond.com/app/en/articles/112748-poll-in-groups) and [WhatsApp poll updates](https://blog.whatsapp.com/new-updates-to-polls-and-sharing-with-captions-on-whatsapp).
