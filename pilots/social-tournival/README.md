# RallyHub Social Tournival: hosted-pilot handoff

Not deployed. This source is outside the live app's build and deploy paths. To build the transfer package:

    node pilots/social-tournival/pack.mjs /tmp/social-tournival-hosted

The package includes the shared draw/scoring engine, host/player views, approved RallyHub mark, event-only API and storage schema. Do not copy any live RallyHub data or secrets. No payments, external email providers, workflows, club roster, rankings, Spond or DUPR.

## Launch gate: a separate app only

1. Confirm authority for a fresh app in the existing workspace and its backend-function entitlement. Create empty via the file route, no AI Builder prompt. Stop on any cost/approval gate. App ID must be neither RallyHub nor existing Tournival UAT. Use the included Base44 hostname rather than buying a domain.
2. Transfer the package only there. Preserve the starter's built-in auth and wire /social/host/:event under its sign-in guard, passing the app's base44 client and the route event parameter into SocialPilotHost. Preserve the return path through sign-in. Mount SocialPilotPlayer with the same client at /social/player, readable without sign-in by a valid URL-fragment secret. Add no event index. Import src/socialHostedPilot.css. App-wide private would block anonymous players; use public entry and secure routes/backend/records explicitly. Disable app remixing/discovery if supported.
3. Deploy only the separate app from a verified checkpoint. Verify before binding a second person. In the pilot app only, provision a synthetic, non-editor/non-admin test user using normal auth. Seed one admin-managed SocialPilotEvent with random 32-char hex event_slug, title, genuine host_user_id, short host_expires_ms UTC epoch milliseconds, revision:0, revoked:false and empty state_json. Never grant a club or workspace role.
4. Greenlight only after independent host and player browser contexts on the actual hosted domain prove: signed-out host login returns to correct event; wrong account cannot use forwarded URL; correct ordinary user can draw, score and finish; anonymous player sees scoped projection and cannot write; expiry and revocation work; direct entity CRUD is blocked to normal users and anonymous callers; scores refresh across devices and survive reload; two simultaneous writes persist only one. Trace no calls to Clare or live RallyHub. Real Base44 identity, row-level policy and atomic update behaviour remain unverified locally.
5. Collect only the organiser's intended sign-in email after the hosted gate passes. Bind the real immutable account ID to the one event, no admin/editor. Give Brian the host URL to forward unless direct contact is later authorised. Host selects Generate new player link after setup. Another generation revokes the old link; only its hash is persisted. Revoke event access and retire rehearsal data under the agreed retention policy.

Local tests use synthetic principals; the offline file remains available until the hosted launch gate passes.
