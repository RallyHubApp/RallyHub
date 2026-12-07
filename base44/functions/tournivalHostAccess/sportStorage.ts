export async function encodeRehearsalPayload(payload:any, maxLength=15000):Promise<string>{
 const bytes=new TextEncoder().encode(JSON.stringify(payload));
 const compressed=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
 const encoded='gzip:'+btoa(Array.from(compressed,b=>String.fromCharCode(b)).join(''));
 if(encoded.length>maxLength)throw Error('Compressed tournament payload exceeds safe storage capacity');
 return encoded;
}
export async function decodeRehearsalPayload(value:string):Promise<any>{
 if(!value.startsWith('gzip:'))return JSON.parse(value);
 const bytes=Uint8Array.from(atob(value.slice(5)),c=>c.charCodeAt(0));
 return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}

export async function decodeSportState(raw:any){return typeof raw==='string'?await decodeRehearsalPayload(raw):raw;}
export async function encodeSportState(state:any){const raw=JSON.stringify(state);return raw.length<=15000?raw:await encodeRehearsalPayload(state);}
