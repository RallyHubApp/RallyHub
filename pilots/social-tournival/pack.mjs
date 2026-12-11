import {build} from 'esbuild';
import {copyFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {RALLYHUB_BRAND} from '../../src/lib/rallyhubBrand.js';

const target=resolve(process.argv[2]||'/tmp/social-tournival-hosted');
if(!target.startsWith('/tmp/'))throw Error('Export to an isolated /tmp directory, not into RallyHub.');
const dest=(file)=>join(target,file);
const front='src/components/SocialHostedPilot.jsx';
const backend='base44/functions/socialPilot';
const assets='public'+RALLYHUB_BRAND.primary;
const files=[
 ['pilots/social-tournival/entry.ts',backend+'/entry.ts'],
 ['pilots/social-tournival/SocialPilotEvent.jsonc','base44/entities/SocialPilotEvent.jsonc'],
 ['e2e/socialTournivalPilot.css','src/socialHostedPilot.css'],
 ['pilots/social-tournival/README.md','PILOT-HANDOFF.md'],
 [assets,assets],
];
for(const file of [front,backend+'/core.js',...files.map(x=>x[1])])await mkdir(resolve(dest(file),'..'),{recursive:true});
await build({entryPoints:['pilots/social-tournival/HostedPilot.jsx'],outfile:dest(front),bundle:true,format:'esm',
 platform:'browser',external:['react','react-dom/client'],target:'es2022',logLevel:'warning'});
await build({entryPoints:['pilots/social-tournival/api.mjs'],outfile:dest(backend+'/core.js'),bundle:true,format:'esm',
 platform:'neutral',target:'es2022',logLevel:'warning'});
for(const [a,b] of files)await copyFile(a,dest(b));
console.log('Portable Social Tournival candidate: '+target);
