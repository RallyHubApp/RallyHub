# DUPR private cross-format candidate — 30 December 2026

**Private branch only. Not released or certified.** The independent historical Stage 5 UAT has already passed; this candidate does not repeat those provider writes.

## Implemented in this branch

- Player-owned UAT sign-in panel and server-only verified identity/token storage, scoped to the signed-in RallyHub user. Manual profile ID editing removed from the profile and self-service handler. The existing DUPR UAT transport is reused.
- Player rating notification handling in the UAT webhook, with partner check, link uniqueness check, timestamp validation, stale/replay protection and conditional update. Only UAT; no production credentials.
- Shared pure preparation adapters for KOTC, Interclub, Round Robin and Compass. They preserve scores and reject opt-outs, rehearsal, unsupported scoring, missing consent/verified identities, duplicate players and duplicate match IDs. Club submissions require an explicit authoritative club check supplied by the server.

## Checks

- Deno: 15 tests passed, including 5 new cross-format preparation checks, 3 player-link tests, 2 rating snapshot tests and 5 existing Tournival adapter tests.
- Existing UAT runner: 3 tests passed. Frontend build passed. Both modified DUPR function entry points passed Deno type checks.
- No new real DUPR submission or SSO was performed by these tests.

## Still required before a compliance request

1. Wire each format to the preparation service using authoritative stored event/round data, exact participant-to-person mapping and verified player-owned links; never use manually typed IDs. Keep per-round scoring rules and club authority. The new adapters are not yet wired to actual event workflows.
2. Add durable event consent for formats without it, explicit organiser review/approval and safe shared submission/reconciliation using the existing UAT transport and ledger. Do not enable production submission without provider credentials and release approval.
3. Exercise real private UAT player SSO, subscription and webhook-to-profile update, plus actual stored-result submission, corrections, deletion and recovery for every enabled format. Four-account preflight alone does not prove these journeys.
4. Review the existing Tournival automatic UAT submission against the required explicit organiser approval. Resolve the separate Tournival bundle parity failure before any release.
5. Verify the support/dispute route and prepare the provider's platform link, secure reviewer access and step-by-step compliance evidence. Request production review only when the evidence is accurate; production keys are issued by DUPR after approval.
