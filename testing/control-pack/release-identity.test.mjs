import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const baseBrief=JSON.parse(fs.readFileSync('testing/control-pack/test-run-brief.template.json'));
const baseEvidence=JSON.parse(fs.readFileSync('testing/control-pack/evidence-report.template.json'));
Object.assign(baseBrief,{run_id:"RH-SYNTHETIC",target_build:{environment:"preview",commit_hash:"abc",checkpoint_id:"cp1",release_marker_or_asset_hash:"bundle1"},risk_gate:{minimum_required_depth:"RC"},required_layers:["desktop_mobile_browser_robot"],planned_test_cases:[{test_id:"A",layer:"desktop_mobile_browser_robot",mandatory:true}]});
Object.assign(baseEvidence,{run_id:baseBrief.run_id,target_build:{...baseBrief.target_build},risk_gate_result:{minimum_required_depth:"RC",actual_depth:"RC"},environment_proof:{application_rendered_for_required_browser_tests:true},test_cases:[{test_id:"A",status:"PASS",evidence:["synthetic browser proof"]}],persistence_proof:{tested_edits_present_in_persisted_source:true,commit_hash_verified:'abc',checkpoint_id_verified:'cp1'},release_gate:{required_layers_complete:true,ready_to_publish:true},deployment_proof:{publish_claimed:false}});
const scenarios=[
["exact candidate accepted",()=>{},true],
["evidence for older commit",(_,v)=>v.target_build.commit_hash="old",false],
["evidence wrong environment",(_,v)=>v.target_build.environment="production",false],
["no pinned identity",(u,v)=>{for(let k of ["commit_hash","checkpoint_id","release_marker_or_asset_hash"]){u.target_build[k]="";v.target_build[k]="";}},false],
["wrong persisted checkpoint",(_,v)=>v.persistence_proof.checkpoint_id_verified="other",false],
["downgraded risk gate",(_,v)=>{v.risk_gate_result.minimum_required_depth="S";v.risk_gate_result.actual_depth="S"},false],
["browser never rendered",(_,v)=>v.environment_proof.application_rendered_for_required_browser_tests=false,false],
["duplicate evidence ids",(_,v)=>v.test_cases.push({...v.test_cases[0]}),false],
["publish with different asset marker",(_,v)=>v.deployment_proof={publish_claimed:true,production_fingerprint_checked:true,production_matches_release_candidate:true,live_asset_or_release_marker:"old-bundle"},false],
["publish exact marker",(_,v)=>v.deployment_proof={publish_claimed:true,production_fingerprint_checked:true,production_matches_release_candidate:true,live_asset_or_release_marker:"bundle1"},true]
];
for(const [name,mutate,expected] of scenarios)test(name,()=>{
 const b=structuredClone(baseBrief),e=structuredClone(baseEvidence);mutate(b,e);const temp=fs.mkdtempSync(path.join(os.tmpdir(),'rh-evidence-'));const brief=path.join(temp,'brief.json'),evidence=path.join(temp,'evidence.json');fs.writeFileSync(brief,JSON.stringify(b));fs.writeFileSync(evidence,JSON.stringify(e));
 const r=spawnSync(process.execPath,['testing/control-pack/validateEvidence.mjs',brief,evidence],{encoding:'utf8'});assert.equal(r.status,expected?0:1,r.stdout+r.stderr);assert.equal(JSON.parse(r.stdout).release_gate_passed,expected);
});

