import React from 'react';
import {createRoot} from 'react-dom/client';
import TournivalKnockoutDraft from '../src/components/tournival/TournivalKnockoutDraft.jsx';
import TournivalDrawEditor from '../src/components/tournival/TournivalDrawEditor.jsx';
import {generateQualificationFixtures,computeLeaderboard} from '../src/lib/tournivalEngine.js';
import '../src/index.css';

const ids=Array.from({length:20},(_,i)=>'seed-'+(i+1));
const rounds=generateQualificationFixtures(ids,4,4);
const playerMap=Object.fromEntries(ids.map((id,i)=>[id,'Seed '+(i+1)]));
const results=Object.fromEntries(rounds.map(r=>[r.roundNumber,Object.fromEntries(r.courts.map(m=>[m.courtNumber,{scoreA:11,scoreB:6,winner:'A'}]))]));
const ranked=computeLeaderboard(ids,rounds,results,playerMap,ids);
const state={rounds,seedOrder:ids,playerIds:ids,numCourts:4,qualificationGames:4};
function App(){
 const [locked,setLocked]=React.useState(null), [saved,setSaved]=React.useState(0);
 const failed=React.useRef(false);
 return <main className="p-4 space-y-4">
  <TournivalDrawEditor state={state} playerMap={playerMap} onSave={async()=>setSaved(n=>n+1)}/>
  <div data-testid="saved-qualification">{saved}</div>
  {locked?<p role="status">Locked knockout pairs: {locked.length}</p>:<TournivalKnockoutDraft review={{ranked,proposalMode:new URLSearchParams(location.search).has('seed-only')?'original-seeds-only':undefined}} seeds={ids} rounds={rounds} results={results}
    onCancel={()=>setLocked([])} onConfirm={async(pairs)=>{if(!failed.current){failed.current=true;throw Error('Temporary save failure');}setLocked(pairs);}}/>}
 </main>;
}
createRoot(document.getElementById('root')).render(<App/>);
