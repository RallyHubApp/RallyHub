const esc=(v:string)=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function renderUpdateBody(blocks:any,plain:string){
 if(!Array.isArray(blocks))return '<p style="white-space:pre-line">'+esc(plain)+'</p>';
 if(blocks.length>100)throw Error('Too many message blocks');
 return blocks.map(b=>{
 const tag=['p','h2','h3','li'].includes(b.tag)?b.tag:'p';
 const align=['left','center','right'].includes(b.align)?b.align:'left';
 const runs=Array.isArray(b.runs)?b.runs:[];
 const body=runs.map((r:any)=>{
 let t=esc(String(r.text||'')).replaceAll('\n','<br>');
 if(r.bold)t='<strong>'+t+'</strong>';if(r.italic)t='<em>'+t+'</em>';if(r.underline)t='<u>'+t+'</u>';
 const size=[12,14,16,18,20,24].includes(Number(r.size))?Number(r.size):16;
 const color=/^#[0-9a-f]{6}$/i.test(r.color||'')?r.color:'#172033';
 if(/^https:\/\/[^\s]+$/i.test(r.url||''))t='<a href="'+esc(r.url)+'">'+t+'</a>';
 return '<span style="font-size:'+size+'px;color:'+color+'">'+t+'</span>';
 }).join('');
 return '<'+tag+' style="text-align:'+align+';white-space:pre-line">'+body+'</'+tag+'>';
 }).join('');
}
