import {safeUpdateHtml} from './tournivalHtml.ts';
import {renderUpdateBody} from './tournivalRichText.ts';
import {renderBasicBrandedEmail} from './clareBrandedRenderer.ts';

const clean=(value:unknown,max=4000)=>String(value??'').trim().slice(0,max);
const esc=(v:string)=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const base='https://rallyhub.ie';
export const UPDATE_MERGE_FIELDS=['FIRST_NAME','EVENT_NAME','EVENT_DATE','START_TIME','VENUE'] as const;
function dateLabel(value:unknown){
 const date=clean(value,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return '';
 const at=new Date(date+'T12:00:00Z');
 return Number.isNaN(at.getTime())?'':new Intl.DateTimeFormat('en-IE',{dateStyle:'long',timeZone:'UTC'}).format(at);
}
function personalise(template:string,fields:Record<string,string>,html=false){
 return template.replace(/\{\{\s*([A-Z][A-Z0-9_]*)\s*\}\}/g,(_match,key)=>{
  if(!Object.prototype.hasOwnProperty.call(fields,key))throw Error('Unsupported personalisation field: '+key);
  return html?esc(fields[key]):fields[key];
 });
}
export function eventMessageButton(input:any,eventId:string,rehearsal=false){
 if(!input||input.kind==='none')return null;
 const id=clean(eventId,128);
 if(!/^[a-zA-Z0-9_-]+$/.test(id))throw Error('The active event link could not be verified.');
 const kind=clean(input.kind,32),label=clean(input.label,80);
 if(!label)throw Error('Add a label for your message button.');
 let url='';
 if(kind==='my_tournival')url=rehearsal?'https://example.invalid/rehearsal-player-link':base+'/tournival/player/event_'+id;
 else if(kind==='results')url=rehearsal?'https://example.invalid/rehearsal-results':base+'/tournival/live/'+id;
 else if(kind==='custom'){
  const raw=clean(input.url,1800);
  let u:URL;
  try{u=new URL(raw)}catch{throw Error('Enter a complete HTTPS link for your message button.');}
  if(u.protocol!=='https:'||u.username||u.password||/\{\{|\s/.test(raw))
   throw Error('Enter a complete HTTPS link for your message button.');
  url=rehearsal?'https://example.invalid/rehearsal-custom-link':u.href;
 }else throw Error('Choose a supported button destination.');
 return {kind,label,url};
}
export function renderBrandedActionButton(button:{label:string,url:string},brand:any){
 const v=clean(brand?.colours?.primary,8);
 const color=/^#[0-9a-f]{6}$/i.test(v)?v:'#172033';
 const channels=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255);
 const luminance=channels.map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4)
  .reduce((n,c,i)=>n+c*[0.2126,0.7152,0.0722][i],0);
 const ink=luminance>0.179?'#000000':'#ffffff';
 return '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding:12px 0 16px"><a href="'+esc(button.url)+'" style="display:inline-block;background:'+color+';color:'+ink+';font-weight:bold;text-decoration:none;padding:12px 20px;border-radius:6px">'+esc(button.label)+'</a></td></tr></table>';
}
export function composeTournivalUpdate({body,event,brand,club,recipient,rehearsal=false}:any){
 const fields={
  FIRST_NAME:clean(recipient?.full_name,160).split(/\s+/)[0]||'Alex',
  EVENT_NAME:clean(event.name,180),
  EVENT_DATE:dateLabel(event.start_date),
  START_TIME:clean(event.event_start_time,24),
  VENUE:clean(event.location,200)
 };
 const channel=body.channel==='whatsapp'?'whatsapp':'email';
 const subject=personalise(clean(body.subject,200),fields).slice(0,200);
 const heading=personalise(clean(body.heading,200)||'Player update',fields).slice(0,200);
 const text=personalise(clean(body.message),fields);
 const original=channel==='email'&&typeof body.html==='string'&&body.html
  ?safeUpdateHtml(body.html).split(/(<[^>]*>)/g).map((part,i)=>{
    if(i%2===0)return personalise(part,fields,true);
    if(part.includes('{{'))throw Error('Personalisation fields belong in message text, not a link or style.');
    return part;
   }).join(''):renderUpdateBody(null,text);
 const button=channel==='email'?eventMessageButton(body.actionButton,event.id,rehearsal):null;
 const html=renderBasicBrandedEmail(original+(button?renderBrandedActionButton(button,brand):''),brand,club,club.name,heading,event.name);
 return {subject,html,text:button?[text,button.label+': '+button.url].filter(Boolean).join('\n\n'):text,button};
}

