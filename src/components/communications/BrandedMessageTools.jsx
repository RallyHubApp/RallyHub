import React,{useState} from 'react';
const control='rounded border bg-white p-2 text-sm';

export function PersonalisationFields({fields,onInsert}){
 return <div className="flex flex-wrap items-center gap-2" aria-label="Personalisation fields">
  <span className="text-sm font-medium">Insert a field:</span>
  {fields.map(([key,label])=><button type="button" className={control} key={key}
   onMouseDown={e=>e.preventDefault()} onClick={()=>onInsert(key)}>{label}</button>)}
 </div>;
}

export function MessageButtonEditor({value,onChange,destinations}){
 return <fieldset className="grid gap-2 rounded-lg border p-3">
  <legend className="px-1 text-sm font-medium">Add a message button</legend>
  <label>Button destination<select className={control+' block w-full'} value={value.kind} onChange={e=>{
    const option=destinations.find(d=>d.kind===e.target.value);
    onChange({kind:e.target.value,label:option?.label||'',url:''});
  }}><option value="none">No button</option>
   {destinations.map(o=><option key={o.kind} value={o.kind}>{o.name}</option>)}
  </select></label>
  {value.kind!=='none'&&<label>Button label<input className={control+' block w-full'} maxLength={80}
    value={value.label} onChange={e=>onChange({...value,label:e.target.value})}/></label>}
  {value.kind==='custom'&&<label>Button link<input type="url" className={control+' block w-full'} placeholder="https://"
    value={value.url} onChange={e=>onChange({...value,url:e.target.value})}/></label>}
 </fieldset>;
}

export function BrandedMessagePreview({preview,busy,onPreview,channel}){
 const [device,setDevice]=useState('desktop');
 return <section className="min-w-0 space-y-2" aria-label="Message preview">
  <button type="button" disabled={busy} className={control+' font-semibold'} onClick={onPreview}>
   {busy?'Rendering preview…':channel==='email'?'Preview email':'Preview WhatsApp'}
  </button>
  {!preview?<p className="text-sm text-slate-600">Preview the current message before queueing.</p>:channel==='email'?
   <><div className="flex gap-2"><span className="self-center text-sm">Sample recipient: Alex</span>
      {['desktop','mobile'].map(d=><button type="button" key={d} className={control}
      aria-pressed={device===d} onClick={()=>setDevice(d)}>{d==='desktop'?'Desktop':'Mobile'}</button>)}
    </div>
    <p className="text-sm"><strong>Subject:</strong> {preview.subject}</p>
    {preview.button&&<p className="break-all rounded bg-slate-100 p-2 text-sm">
      <strong>Button destination:</strong>{' '}
      {preview.simulated?<span>{preview.button.url} (sample only)</span>:
        <a href={preview.button.url} target="_blank" rel="noopener noreferrer" className="underline">{preview.button.url}</a>}
      {preview.playerLinkStaged&&preview.button.kind==='my_tournival'&&
        <span className="block">Players can use it once you release the fixtures.</span>}
    </p>}
    <iframe title="Branded email preview" sandbox="" srcDoc={preview.html}
      style={{width:device==='mobile'?'375px':'100%',maxWidth:'100%',height:620,display:'block',margin:'auto'}}
      className="rounded border"/>
   </>:<pre className="whitespace-pre-wrap">{preview.text}</pre>}
 </section>;
}

