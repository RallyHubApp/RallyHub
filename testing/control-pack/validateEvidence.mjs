import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const [briefArg, evidenceArg] = process.argv.slice(2);
if (!briefArg || !evidenceArg) {
  console.error('Usage: node testing/control-pack/validateEvidence.mjs <test-run-brief.json> <evidence-report.json>');
  process.exit(2);
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'testing/control-pack/testing-manifest.json'), 'utf8'));
const gate = JSON.parse(fs.readFileSync(path.join(root, 'testing/control-pack/risk-gate.json'), 'utf8'));
const brief = JSON.parse(fs.readFileSync(path.resolve(root, briefArg), 'utf8'));
const evidence = JSON.parse(fs.readFileSync(path.resolve(root, evidenceArg), 'utf8'));
const errors = [];
const blocks = [];

if (!brief.run_id || evidence.run_id !== brief.run_id) errors.push('Evidence run_id does not match the Test Run Brief.');
if (brief.protocol_versions?.master_testing_blueprint !== manifest.master_blueprint_version) errors.push('Brief blueprint version is not current.');
if (evidence.protocol_versions?.master_testing_blueprint !== manifest.master_blueprint_version) errors.push('Evidence blueprint version is not current.');
if (brief.protocol_versions?.testing_control_pack !== manifest.control_pack_version) errors.push('Brief Control Pack version is not current.');
if (evidence.protocol_versions?.testing_control_pack !== manifest.control_pack_version) errors.push('Evidence Control Pack version is not current.');

// Never accept self-reported evidence for a different build than the approved brief.
const pinnedFields = ['commit_hash','checkpoint_id','release_marker_or_asset_hash'];
const target = brief.target_build || {};
const observed = evidence.target_build || {};
const hasPinnedIdentity = pinnedFields.some(k=>typeof target[k]==='string' && target[k].trim());
if (!hasPinnedIdentity) blocks.push('Test Run Brief has no pinned build identity.');
if (!target.environment || target.environment !== observed.environment) blocks.push('Evidence environment does not match the approved Test Run Brief.');
for (const k of pinnedFields) {
  if (target[k] && observed[k] !== target[k]) blocks.push('Evidence target build mismatch: '+k+'.');
}
if (target.commit_hash && evidence.persistence_proof?.commit_hash_verified !== target.commit_hash) blocks.push('Persisted commit does not match the pinned candidate.');
if (target.checkpoint_id && evidence.persistence_proof?.checkpoint_id_verified !== target.checkpoint_id) blocks.push('Persisted checkpoint does not match the pinned candidate.');

const ranks = gate.depth_rank;
const briefDepth = brief.risk_gate?.minimum_required_depth;
const evidenceDepth = evidence.risk_gate_result?.minimum_required_depth;
if (!briefDepth || !ranks[briefDepth]) errors.push('Approved brief minimum required depth missing or invalid.');
if (evidenceDepth && (!ranks[evidenceDepth] || ranks[evidenceDepth] < ranks[briefDepth])) blocks.push('Evidence attempts to lower the approved risk gate.');
const requiredDepth = [briefDepth,evidenceDepth].filter(d=>ranks[d]).sort((a,b)=>ranks[b]-ranks[a])[0];
const actualDepth = evidence.risk_gate_result?.actual_depth || evidence.selected_depth;
if (!requiredDepth || !ranks[requiredDepth]) errors.push('Minimum required depth is missing or invalid.');
if (!actualDepth || !ranks[actualDepth]) errors.push('Actual test depth is missing or invalid.');
if (ranks[actualDepth] < ranks[requiredDepth]) blocks.push(`Actual test depth ${actualDepth} is below required depth ${requiredDepth}.`);

const cases = evidence.test_cases || [];
const evidenceById = new Map(cases.map(test=>[test.test_id,test]));
if (evidenceById.size !== cases.length) blocks.push('Evidence contains duplicate test ids.');
const plans = brief.planned_test_cases || [];
if (new Set(plans.map(t=>t.test_id)).size !== plans.length) blocks.push('Brief contains duplicate test ids.');
const browserRequired = (brief.required_layers || []).includes('desktop_mobile_browser_robot') ||
  plans.some(t=>t.mandatory && t.layer==='desktop_mobile_browser_robot');
if (browserRequired && evidence.environment_proof?.application_rendered_for_required_browser_tests !== true) blocks.push('Required browser gate never rendered the application.');
for (const planned of brief.planned_test_cases || []) {
  if (!planned.mandatory) continue;
  const actual = evidenceById.get(planned.test_id);
  if (!actual) {
    blocks.push(`Missing mandatory test case ${planned.test_id}.`);
    continue;
  }
  if (!manifest.result_states.includes(actual.status)) errors.push(`Invalid status for ${planned.test_id}: ${actual.status}`);
  if (actual.status === 'FAIL') blocks.push(`Mandatory test ${planned.test_id} failed.`);
  if (actual.status === 'BLOCKED') blocks.push(`Mandatory test ${planned.test_id} is blocked.`);
  if (!Array.isArray(actual.evidence) || actual.evidence.length === 0) blocks.push(`Mandatory test ${planned.test_id} has no evidence.`);
}

const unresolvedP0 = Number(evidence.release_gate?.unresolved_P0 || 0);
const unresolvedP1 = Number(evidence.release_gate?.unresolved_P1 || 0);
if (unresolvedP0 > 0) blocks.push(`${unresolvedP0} unresolved P0 defect(s).`);
if (unresolvedP1 > 0) blocks.push(`${unresolvedP1} unresolved P1 defect(s).`);
if (evidence.release_gate?.unresolved_security_or_tenant_isolation_failure) blocks.push('Unresolved security or tenant-isolation failure.');
if (!evidence.release_gate?.required_layers_complete) blocks.push('Required test layers are not complete.');
if (!evidence.persistence_proof?.tested_edits_present_in_persisted_source) blocks.push('Tested edits are not proven in persisted source.');
if (!evidence.persistence_proof?.commit_hash_verified && !evidence.persistence_proof?.checkpoint_id_verified) blocks.push('No persisted commit/checkpoint proof recorded.');

if (evidence.deployment_proof?.publish_claimed) {
  if (!evidence.deployment_proof?.production_fingerprint_checked) blocks.push('Deployment claimed without production fingerprint check.');
  if (!evidence.deployment_proof?.production_matches_release_candidate) blocks.push('Production does not match the release candidate or match is unproven.');
  if (!target.release_marker_or_asset_hash || evidence.deployment_proof?.live_asset_or_release_marker !== target.release_marker_or_asset_hash)
    blocks.push('Published asset fingerprint differs from the pinned release candidate or is missing.');
}

const releaseGatePassed = errors.length === 0 && blocks.length === 0;
const claimedReady = evidence.release_gate?.ready_to_publish === true;
if (claimedReady && !releaseGatePassed) errors.push('Evidence claims ready_to_publish=true but mandatory release conditions are not satisfied.');

console.log(JSON.stringify({
  run_id: brief.run_id,
  report_valid: errors.length === 0,
  release_gate_passed: releaseGatePassed,
  errors,
  blocking_reasons: blocks,
  final_verdict: evidence.final_verdict,
  final_release_state: evidence.final_release_state
}, null, 2));

process.exit(releaseGatePassed && errors.length === 0 ? 0 : 1);
