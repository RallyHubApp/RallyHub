import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const inventoryPath='docs/email/communications-transport-boundaries.json';
const roots=['base44/functions','base44/workflows','src'];
const tokens=/\b(?:SendEmail|sendEmail|sendMail|sendWithConfiguredEmailTransport|sendWithExactTenantTransport)\s*\(|\b(?:gmail\.googleapis\.com|api\.sendgrid\.com|api\.resend\.com|graph\.microsoft\.com\/[^'"]*sendMail|script\.google\.com\/macros)\b|(?:import|from)\s*[^;\n]*['"][^'"]*(?:emailRouter|centreDispatcher|tournivalAutoDispatch)(?:\.ts|\.js)?['"]/;
const inventory={};
const mode=path=>path.startsWith('base44/functions/communicationsEngine/')?'Centre compatibility or dispatcher (not source-callable)':'Existing route held for explicit migration; do not extend/replay';
function walk(dir){
 for(const e of readdirSync(dir,{withFileTypes:true})){
  if(e.name.startsWith('.')||['node_modules','dist','build','coverage'].includes(e.name))continue;
  const path=join(dir,e.name);
  if(e.isDirectory()){walk(path);continue;}
  if(!/\.(?:jsx?|tsx?|mjs|jsonc?)$/.test(path)||/\.(?:test|spec)\./.test(path))continue;
  const lines=readFileSync(path,'utf8').split(/\r?\n/).map(x=>x.trim()).filter(x=>tokens.test(x));
  if(!lines.length)continue;
  inventory[path]={lines:lines.map(x=>createHash('sha256').update(x).digest('hex')).sort(),mode:mode(path)};
 }
}
roots.forEach(walk);
if(process.argv.includes('--initial-baseline')){
 writeFileSync(inventoryPath,JSON.stringify(Object.fromEntries(Object.entries(inventory).sort()),null,2)+'\n');
 console.log('Recorded transport boundary inventory:',Object.keys(inventory).length);
 process.exit(0);
}
const frozen=JSON.parse(readFileSync(inventoryPath,'utf8'));
const drift=[];
for(const [path,{lines}] of Object.entries(inventory)){
 const known=[...(frozen[path]?.lines||[])];
 for(const line of lines){
  const n=known.indexOf(line);
  if(n<0){drift.push(path);break;}
  known.splice(n,1);
 }
}
assert.deepEqual(drift,[],'New or changed direct transport/dispatcher call sites are denied: use the Communications Centre source contract. A migration removing an old bypass is allowed.');
console.log('PASS: no new direct transport/bypass call sites. Existing paths are inventoried, not auto-replayed or represented as migrated.');
