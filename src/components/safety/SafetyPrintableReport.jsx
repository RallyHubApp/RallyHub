import React from 'react';
// Only render from an authorised, explicitly selected submitted record.
export default function SafetyPrintableReport({record}){
 if(!record||record.status!=='submitted')return null;
 return <article aria-label="Confidential incident report" className="space-y-3 p-4"><h2 className="text-xl font-bold">Confidential club incident report</h2><p>Restricted access — not for general distribution</p><dl>{[['Reference',record.id],['Incident date',record.incident_at],['Venue reference',record.venue_id],['Type',record.type],['Factual description',record.description],['Actions',record.actions],['Outcome',record.outcome],['Witnesses',record.witnesses],['Supplies',record.supplies]].map(([k,v])=><React.Fragment key={k}><dt className="font-semibold">{k}</dt><dd className="whitespace-pre-wrap">{v||'Not recorded'}</dd></React.Fragment>)}</dl><h3 className="font-semibold">People involved</h3>{(record.people||[]).map((p,i)=><p key={i}>{p.name} ({p.type})</p>)}<p>Prepared from the submitted record. Insurance suitability requires review.</p></article>;
}
