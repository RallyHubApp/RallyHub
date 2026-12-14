import React from 'react';
import SafetyHostPanel from './SafetyHostPanel';

export default function CompetitionSafetyControl({ rehearsal=false, safetyContext=null, venueLabel, sessionLabel }) {
  return <details className="print:hidden rounded-xl border border-border px-3 py-2" data-testid="competition-safety-control">
    <summary className="cursor-pointer min-h-8 font-semibold">Health &amp; Safety</summary>
    {!rehearsal&&!safetyContext&&<p className="text-sm text-muted-foreground">First-aid guidance only. Follow your club or venue's procedure for confidential incident reports.</p>}
    <SafetyHostPanel rehearsal={rehearsal} safetyContext={rehearsal?null:safetyContext} venueLabel={venueLabel} sessionLabel={sessionLabel} />
  </details>;
}
