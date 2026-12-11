import React from 'react';
import {recoveryClock} from '@/lib/tournivalRecovery';

export default function TournivalRecoveryNotice({endsAt,now,players=[]}){
 if(!(endsAt>now))return null;
 return <div className="rounded-lg border border-amber-500/60 bg-amber-500/10 px-3 py-2 text-sm" aria-live="off">
  <p className="font-semibold">Resting · <span role="timer" aria-label="Player break" className="tabular-nums">{recoveryClock(endsAt,now)}</span></p>
  {players.length>0&&<p className="text-muted-foreground break-words">{players.join(', ')}</p>}
 </div>;
}
