# DUPR compliance readiness — 30 December 2026

**Status: not ready to certify or request production keys as a completed integration.** The independent UAT transport is proven; format commissioning and player-facing compliance remain distinct gates. No production matches were submitted in this audit.

## Evidence

- Original specification: RallyHub Software Control Master §5, including new §5.4 cross-format requirement.
- Original DUPR Integration Verification Stage 5 sign-off: real UAT single and two-match bulk create, correction, duplicate rejection, deletion, and rating webhooks (including post-deletion notifications) passed. This is not a production submission.
- Current authenticated four-account preflight: all four eligible, Brian authorised for the UAT club. Three earlier submissions are recorded deleted; historical rating notifications are present. No new match was submitted in this audit.
- Local tests rerun: three synthetic runner tests and five Tournival adapter tests passed. These use mocks/fixtures, not new provider submissions.
- KOTC readiness: 372 scenarios, 34,833 checks, zero failures. Interclub readiness and reliability gates passed. Tournival V1 sporting, scheduling, operations, timing, pressure and statistics gates passed. These do not certify DUPR transport.
- Tournival bundle parity gate FAILED: the host-access bundled state validator differs from its shared source. This is a separate release regression; do not overwrite concurrent work to fix it without checking ownership.

## Format commissioning

| Format | Current evidence | Remaining gate |
|---|---|---|
| Tournival | Optional UAT adapter, eligibility filtering, review/recovery and UAT-only submission code exist. Rehearsals and timed results excluded. | Verify actual stored-result UAT journey and review/approval semantics; production transport is not commissioned. |
| Interclub | Sporting readiness passed; source inspection did not find a DUPR submission adapter in its workflow. | Connect shared service with both clubs' event agreement, eligibility and authorised review. |
| King of the Court | Sporting readiness passed; DUPR rating can be used as a seed. | Seeding is not reporting. Add opt-in shared reporting only for eligible point-scored events; timed and social play remain excluded unless provider rules permit. |
| Round Robin | Sporting format live unrated; review-only control. | Server explicitly blocks rated mode as not commissioned. Connect verified identities, consent, permissions and shared transport; test real stored results. |
| Compass Draw | Sporting format live unrated; review-only control. | Same commissioning gate as Round Robin; verify all placement matches and duplicate protection. |

## Provider checklist gates

1. Player-owned SSO: the admin UAT connection works, but the normal member profile still exposes a manually editable DUPR ID and states live sync is not connected. Implement and verify the player-facing SSO path and separate any legacy, unverified display data.
2. Ratings/webhooks: historical provider notifications received; verify player-profile updates from authenticated webhook events, replay handling and freshness on the current build.
3. Entitlements and roles: preflight validates the four UAT identities and club authority. Verify negative cases and per-event gating for each format, including unauthorised actors and other tenants.
4. Match management: independent UAT lifecycle passed historically. Verify each sporting adapter against stored results, explicit authorised approval, correct scoring, idempotency, update/delete and recovery. No provider calls from rehearsal or opted-out events.
5. Club permissions: use the submitting user's SSO token and exact club DIRECTOR/ORGANIZER role; prevent cross-tenant submission. Verify positive and negative paths per format.
6. Support and review: confirm accessible support/dispute route and prepare platform URL, secure reviewer test-access instructions and step-by-step compliance evidence. Do not send secrets in ordinary email.

## Release boundary

DUPR's review must approve the integration before issuing production keys. Request the review only when the compliance evidence is accurate. Until then keep production submission disabled and do not claim all formats are connected. No email, production credentials, live provider submission or application release was made as part of this audit.
