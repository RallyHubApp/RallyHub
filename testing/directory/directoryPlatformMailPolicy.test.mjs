import test from 'node:test';
import assert from 'node:assert/strict';
import { planDirectoryPlatformDelivery as plan } from '../../base44/shared/directoryPlatformMailPolicy.mjs';

const platform = { owner_scope: 'platform' };
const expectedPlatformMailbox = 'rallyhub@example.test';
function specimen() {
  const purpose = 'directory_claim_coaching';
  const binding = { source_id: 'listing-123', occurrence_id: 'intended-dispatch-1' };
  const url = 'https://rallyhub.ie/directory/claim?token=fixture-only';
  return {
    source: { ...platform, ...binding, module: 'directory', purpose },
    audience: { ...platform, ...binding, email: 'Coach@example.test', eligible: true, expected_cta_url: url },
    template: { ...platform, id: 'template-1', version: 'v1', purpose, channel: 'email', status: 'approved', brand_kit_id: 'platform-brand-1' },
    brand: { ...platform, id: 'platform-brand-1', status: 'active' },
    transport: { ...platform, purpose: 'directory', status: 'configured', provider: 'gmail_connector', sender_email: expectedPlatformMailbox, verified_account: expectedPlatformMailbox },
    expectedPlatformMailbox,
    cta: { resolved: true, url },
  };
}

test('Plans explicitly platform-owned Directory mail with no fabricated tenant/club', async () => {
  const result = await plan(specimen());
  assert.equal(result.ownerScope, 'platform');
  assert.equal(result.transportPurpose, 'directory');
  assert.equal(result.purpose, 'directory_claim_coaching');
  assert.equal(result.senderEmail, expectedPlatformMailbox);
  assert.equal('tenantId' in result, false);
  assert.equal('clubId' in result, false);
  assert.match(result.deliveryKey, /^[a-f0-9]{64}$/);
});

test('Stable retry key is unaffected by address case, editing template or generating a replacement of same CTA', async () => {
  const current = specimen();
  const original = await plan(current);
  current.template.version = 'v2';
  current.audience.email = ' coach@EXAMPLE.TEST ';
  current.cta.url = current.audience.expected_cta_url = 'https://rallyhub.ie/directory/claim?token=fixture-replacement';
  assert.equal((await plan(current)).deliveryKey, original.deliveryKey);
  current.source.occurrence_id = current.audience.occurrence_id = 'intended-new-dispatch';
  assert.notEqual((await plan(current)).deliveryKey, original.deliveryKey);
});

const cases = {
  'tenant source': [s => s.source.tenant_id = 'fixture-club', /platform source/],
  'tenant recipient': [s => s.audience.owner_scope = 'tenant', /recipient/],
  'wrong listing recipient': [s => s.audience.source_id = 'unrelated', /recipient/],
  'recipient not eligible': [s => s.audience.eligible = false, /recipient/],
  'bundled recipients': [s => s.audience.email = 'a@example.test,b@example.test', /recipient/],
  'draft': [s => s.template.status = 'draft', /approved platform template/],
  'legacy-only purpose': [s => s.source.purpose = s.template.purpose = 'directory_claim', /not approved/],
  'wrong template purpose': [s => s.template.purpose = 'directory_welcome', /approved platform template/],
  'wrong brand': [s => s.brand.id = 'club-brand', /platform branding/],
  'tenant brand': [s => s.brand.club_id = 'club', /platform branding/],
  'wrong credential identity': [s => s.transport.verified_account = 'club@example.test', /platform Gmail/],
  'missing credential identity': [s => delete s.transport.verified_account, /platform Gmail/],
  'unavailable connector': [s => s.transport.status = 'pending', /platform Gmail/],
  'club fallback': [s => s.transport.owner_scope = 'tenant', /platform Gmail/],
  'Apps Script fallback': [s => s.transport.provider = 'google_apps_script', /platform Gmail/],
  'link spoof': [s => s.cta.url = 'https://rallyhub.ie.example.test/token', /source-bound RallyHub link/],
  'other listing link': [s => s.cta.url = 'https://rallyhub.ie/directory/claim?token=other-listing', /source-bound RallyHub link/],
  'unresolved placeholder': [s => s.cta.resolved = false, /source-bound RallyHub link/],
};
for (const [label, [mutate, error]] of Object.entries(cases)) test(`Fails closed: ${label}`, async () => {
  const current = specimen();
  mutate(current);
  await assert.rejects(plan(current), error);
});
