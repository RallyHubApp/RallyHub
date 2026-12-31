# DUPR cross-format private candidate — 30 December 2026

## Scope and status

Private branch only. No merge, production publication, real member changes or production ratings. Do not certify readiness or request production keys until the remaining hosted checks below are verified. The standalone Stage 5 UAT transport was previously tested with real provider responses for create, bulk create, correction, duplicate rejection, delete and rating webhooks. This does not prove the new format paths on a hosted authenticated device.

## Candidate implemented

- Own-account SSO, verified provider identity, BASIC_L1 entitlement check, encrypted token storage, rating subscription and RATING/RATING_SEED handling. Manual member DUPR ID entry removed in candidate.
- Server reconstructs recorded results for King of the Court, Interclub, Tournival, Round Robin and Compass Draw. Legacy Single/Double Elimination, Consolation, Ladder League and Mixed Doubles (plus legacy Round Robin/Compass) use an explicit organiser-confirmed scoring rule and best-of setting, preserving individual games rather than guessing. Scope is tenant/club/event, with source checks, per-round scoring, completed results, event opt-in, participant consent and verified links. Timed, rehearsal, incomplete and invalid results are excluded.
- Explicit review and confirmation, exact-result digest, Super Admin UAT-only submit, test-account allowlist and shared existing transport. Scoped submission ledger stores provider match codes. Update/delete require a scoped acknowledged record, fresh review and explicit confirmation. Unknown outcomes remain in reconciliation; no automatic retry.
- Per-event compare-and-set lock protects concurrent UAT submissions and management. An aged lock requires explicit Super Admin review and release.
- Private panels added to host and signed-in participant surfaces where the active club can be verified. No public anonymous player can submit or change provider records.

## Evidence

- Deno type-check passed for integration and webhook entry points.
- 41 Deno tests passed, including five format reconstruction/consent checks and legacy format multi-game validation, role and tenant rejection, stale review, locking, update/delete recovery, mocked player SSO/entitlement/encryption/subscription, and webhook parsing. Provider calls in new tests were mocked.
- Frontend production build passed. No provider match was created by these new tests.
- Authenticated Base44 branch preview in Test Data mode ran the server-side in-memory compliance runner: 60/60 checks passed across KOTC, Interclub, Tournival, Round Robin, Compass and legacy formats. No provider calls or real records were written. This is not a real player SSO or provider lifecycle test.

## Remaining release gates

1. The hosted admin synthetic runner passed. Still verify actual player-owned DUPR UAT SSO in the private preview using the designated test accounts, then eligible/ineligible state, event consent and rating/webhook refresh. This requires the owner to complete the provider's sign-in/consent. Do not copy admin tokens to player accounts. Verify actual links and access with the four designated test identities, not real members.
2. Once player-owned SSO is verified, run an authorised isolated UAT create/review/update/delete and recovery through the new format paths, recording provider receipts and verifying no duplicate or unintended submissions. The Base44 Test Data database is separate, but external provider requests remain real. Check scoped organiser permissions and negative cases. Do not use a live tournament as a test fixture.
3. Confirm provider classification and review instructions for each enabled format; prepare the accurate compliance summary, private platform URL and safe test access. Show Brian the actual email draft for approval before sending to tech@mydupr.com.
4. Production credentials and production review are controlled by DUPR. Do not enable live submissions or merge without separate approval.

Provider checklist: https://dupr.gitbook.io/dupr-raas
