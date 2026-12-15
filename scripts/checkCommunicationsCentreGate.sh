#!/usr/bin/env bash
# Synthetic only. No app API, credentials, actual email or checkout calls.
set -euo pipefail
npm run test:communications-boundary
npm run test:tournival-comms
npm run test:tournival-backend-preflight
node scripts/tournivalAppsScriptReceiptGate.mjs
node scripts/tournivalOutboundWorkerGate.mjs
node --test tests/comms-standard-event-context.test.mjs tests/comms-membership-guest-context.test.mjs tests/comms-workflow-inventory.test.mjs testing/directory/directoryPlatformMailPolicy.test.mjs
deno test --cached-only --allow-env=TOURNIVAL_OUTBOUND_WORKER_KEY,FIXTURE_GATEWAY_KEY \
  scripts/communicationsCentreContractGate.ts scripts/centreSenderPolicyGate.ts \
  scripts/standardEventConfirmationPilotGate.ts scripts/directoryWelcomePilotGate.ts \
  scripts/tournivalOutboundSchedulerGate.ts scripts/tournivalOutboundWorkloadGate.ts \
  scripts/membershipStandingEligibilityGate.ts scripts/approvedBatchWakeGate.ts scripts/tenantMembershipGuestPilotGate.ts tests/comms-membership-guest-centre-gate.ts
