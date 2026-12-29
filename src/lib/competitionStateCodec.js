const MAX_RAW=512000,MAX_FIELD=18000,THRESHOLD=12000,PREFIX='gz1:';
const utf8=new TextEncoder();
const encode64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=4096)s+=String.fromCharCode(...bytes.subarray(i,i+4096));return btoa(s);};
const decode64=s=>{if(!/^[A-Za-z0-9+/]+={0,2}$/.test(s)||s.length>MAX_FIELD)throw Error('Invalid compressed state');return Uint8Array.from(atob(s),x=>x.charCodeAt(0));};
async function collect(stream,limit){const reader=stream.getReader(),chunks=[];let total=0;try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();throw Error('Stored competition exceeds safe limit');}chunks.push(value);}}finally{reader.releaseLock();}const result=new Uint8Array(total);let offset=0;for(const c of chunks){result.set(c,offset);offset+=c.byteLength;}return result;}
export async function packCompetitionJSON(value){const plain=JSON.stringify(value),raw=utf8.encode(plain);if(raw.length>MAX_RAW)throw Error('Competition state exceeds safe capacity');if(raw.length<=THRESHOLD)return plain;
 const zipped=await collect(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip')),MAX_FIELD);
 const result=PREFIX+encode64(zipped);if(utf8.encode(result).length>MAX_FIELD)throw Error('Competition state exceeds tested storage capacity');return result;
}
export async function unpackCompetitionJSON(value){if(typeof value!=='string')throw Error('Invalid competition field');if(!value.startsWith(PREFIX)){if(utf8.encode(value).length>MAX_RAW)throw Error('Competition state exceeds safe capacity');return JSON.parse(value);}
 if(value.length>MAX_FIELD)throw Error('Compressed field exceeds capacity');const bytes=decode64(value.slice(PREFIX.length)),raw=await collect(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),MAX_RAW);return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}

// Keep every receipt for exact replay. Multiple bounded fields remain on the
// same canonical CAS row, so sharding never adds requests or partial writes.
export const RECEIPT_LIMIT=256;
export async function packCompetitionReceipts(receipts){
 if(!Array.isArray(receipts)||receipts.length>RECEIPT_LIMIT)throw Error('Competition receipt capacity exceeded');
 const fields={};for(let i=0;i<8;i++){const name=i===0?'receipts_json':'receipts_'+(i+1)+'_json';fields[name]=await packCompetitionJSON(receipts.slice(i*32,(i+1)*32));}return fields;
}
export async function unpackCompetitionReceipts(row){
 const names=['receipts_json',...Array.from({length:7},(_,i)=>'receipts_'+(i+2)+'_json')],segments=await Promise.all(names.map(n=>unpackCompetitionJSON(row[n]??'[]')));
 if(segments.some(x=>!Array.isArray(x)))throw Error('Invalid receipt storage');
 const combined=segments.flat();if(combined.length>RECEIPT_LIMIT||new Set(combined.map(x=>x.id)).size!==combined.length)throw Error('Invalid receipt history');
 return combined;
}
