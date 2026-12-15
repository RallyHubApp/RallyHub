# KOTC and Interclub: Communications Centre migration gate

The private pure adapter accepts server-loaded authoritative facts and a centre-verified
grant scoped to one module, event, tenant and club. It resolves recipients and relative
existing CTA routes only. It never authenticates, renders, creates tokens, sends, or queues.

| Existing surface | Existing backend and assets | Proposed facts source |
| --- | --- | --- |
| KOTC Results/Player Link email actions | kotcResultsShare owns preview, sender choice, editable HTML, direct delivery and KotcSessionShareRecipient history; existing `/kotc-live/:token` must stay active | Linked Player for same tenant/club + exact session participant + active KotcSessionShare; retain club restrictions and membership checks |
| Interclub results | interclubResultsEmail owns preview, approved results design, delivery/audit; person-scoped `/interclub-results/:token` | Event participants with completed, draw, retired or forfeit competition result (exclude showcases), exact active recipient token |
| Interclub updates | interclubTournamentUpdate owns in-app broadcast, approved Clare v Galway artwork, press preview and optional direct mail | Eligible assigned sides + existing `/club-challenge/display/:token`; preserve the independent broadcast controls |

Intentionally fail closed for absent tenant/club linkage, missing CTA token, revoked or
withdrawn/no-show recipient, and ambiguous shared mailbox. A represented guest club
is not the hosting club and is not a reason to redefine the event’s tenant. Do not copy
another tenant's Player record or infer a player link. Issue any needed tokens through
the existing separately authorised mechanism before preparing the recipient snapshot.
Do not use hard-coded Clare markup as a multi-tenant default; bring the actual approved
assets and signature into the Centre as tenant-specific templates, with visual comparison.

Transition: integration must verify active grants on authenticated requests and complete
scoped fetches from actual records. Normalise scope-matched KOTC delivery rows from
`delivery_status` and Interclub results/update history to the adapter’s delivery facts.
A legacy accepted attempt must not replay; unresolved or collection-only history must
be reconciled before enabling an overlapping event/purpose. Existing in-app broadcast,
players' result pages, and already-issued URLs stay unchanged. At cutover, only one
sender may be active per module/purpose; drain or quarantine in-flight rows before the
old transport endpoint is switched off. Reverting the entry point must not re-enable
legacy sends for a centre-owned audience. Never bulk replay historic events.

Not enabled by this checkpoint: backend database integration, legacy history mapping/
completeness/reconciliation, shared centre routes, feature flags, previews or queue,
real authenticated separate-role rehearsals, delivery, or publishing.
