import {build} from 'esbuild';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const out=process.env.SOCIAL_DEMO_PATH||'/tmp/social-pilot/social-tournival-practice.html';
const js=await build({entryPoints:['e2e/socialTournivalPilot.jsx'],bundle:true,platform:'browser',minify:true,write:false,
 define:{'process.env.NODE_ENV':'"production"'}});
const text=js.outputFiles[0].text.replaceAll('</script','<\\/script');
const css=await readFile('e2e/socialTournivalPilot.css','utf8');
await mkdir(out.slice(0,out.lastIndexOf('/')),{recursive:true});
await writeFile(out,'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Social Tournival practice</title><style>'+css+'</style><div id="pilot"></div><script>'+text+'</script></html>');
console.log('Packaged standalone demo.');
