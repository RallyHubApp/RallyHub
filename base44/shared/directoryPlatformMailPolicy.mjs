// Private contract specimen only. Do not call from legacy send paths until reviewed.
// Inputs must come from registered server-side source/audience/approval resolvers, not a browser.
const purposes = new Set([
  'directory_claim_coaching',
  'directory_coaching_profile_completed',
  'directory_quarterly_review',
  'directory_welcome',
]);
const organizerDomain = 'https://rallyhub.ie';
const email = value => String(value ?? '').trim().toLowerCase();
const validEmail = value => /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(value);
const requireTrue = (value, reason) => { if (!value) throw new Error(reason); };
const isPlatform = value => value?.owner_scope === 'platform' && !value.tenant_id && !value.club_id;
const asUrl = value => { try { return new URL(value); } catch { return null; } };
const stableHash = async value => {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value))));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
};

export async function planDirectoryPlatformDelivery({ source, audience, template, brand, transport, cta, expectedPlatformMailbox }) {
  requireTrue(isPlatform(source) && source.module === 'directory' && source.source_id && source.occurrence_id, 'Explicit Directory platform source required');
  requireTrue(purposes.has(source.purpose), 'Purpose is not approved for Directory migration');
  requireTrue(isPlatform(template) && template.status === 'approved' && template.channel === 'email' && template.purpose === source.purpose && template.id && template.version, 'Approved platform template required');
  requireTrue(isPlatform(brand) && brand.status === 'active' && brand.id === template.brand_kit_id, 'Active platform branding required');
  const expected = email(expectedPlatformMailbox);
  requireTrue(isPlatform(transport) && transport.purpose === 'directory' && transport.provider === 'gmail_connector' && transport.status === 'configured' && validEmail(expected) &&
    email(transport.sender_email) === expected && email(transport.verified_account) === expected, 'Verified RallyHub platform Gmail required');
  const recipient = email(audience?.email);
  requireTrue(isPlatform(audience) && audience.source_id === source.source_id &&
    audience.occurrence_id === source.occurrence_id && audience.eligible === true && validEmail(recipient), 'Eligible source-bound recipient required');
  const url = asUrl(cta?.url);
  const expectedUrl = asUrl(audience.expected_cta_url);
  requireTrue(cta?.resolved === true && url && expectedUrl && url.origin === organizerDomain &&
    !url.username && !url.password && url.href === expectedUrl.href, 'Trusted source-bound RallyHub link required');
  return {
    ownerScope: 'platform', module: 'directory',
    sourceId: source.source_id, occurrenceId: source.occurrence_id,
    templateId: template.id, templateVersion: template.version, purpose: source.purpose,
    transportPurpose: 'directory', senderEmail: expected, recipient,
    // Preserve the occurrence across retries/template edits; an intentional new dispatch has a new occurrence ID.
    deliveryKey: await stableHash(['platform', 'directory', source.source_id, source.occurrence_id, source.purpose, 'email', recipient]),
    ctaUrl: url.href,
  };
}
