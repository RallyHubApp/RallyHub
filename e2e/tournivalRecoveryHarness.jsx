import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import TournivalLiveScoring from '../src/components/tournival/TournivalLiveScoring.jsx';
import TournivalKnockout from '../src/components/tournival/TournivalKnockout.jsx';
import {applyMatchCommand} from '../src/lib/tournivalMatchCommand.js';
import '../src/index.css';
const clock=Date.now(),names={a:'Alex Example',b:'Brooke Example',c:'Cian Example',d:'Dee Example',e:'Evan Example',f:'Fran Example',g:'Gail Example',h:'Hugh Example'};
const first={id:'first',teamA:['a','b'],teamB:['c','d'],round:1,order:0,revision:1,status:'playing',court:1,calledAt:clock-61000,actualMatchStartedAt:clock-60000};
const next={id:'next',teamA:['a','e'],teamB:['f','g'],round:2,order:0,revision:0,status:'waiting',court:null,actualMatchStartedAt:null};
const late={...next,id:'late',teamA:['b','h'],order:1};
const pair=(n,a,b)=>({seed:n,player1:{id:a,name:names[a]},player2:{id:b,name:names[b]}});
const p1=pair(1,'a','b'),p2=pair(2,'c','d'),p3=pair(3,'e','f'),p4=pair(4,'g','h');
const knockoutState={currentStage:'Final',pairs:[p1,p2,p3,p4],bracket:[
 {id:'sf1',label:'Semi-final 1',stage:'SF',pair1:p1,pair2:p2,court:1,actualMatchStartedAt:clock-630000,finishedAt:clock-30000,result:{scoreA:11,scoreB:8,winner:'A'}},
 {id:'gold',label:'Gold final',stage:'Final',pair1:p1,pair2:p3,court:1},
 {id:'bronze',label:'Bronze play-off',stage:'3rd',pair1:p2,pair2:p4,court:2}
]};
const params=new URLSearchParams(location.search);
const base={actualStartedAt:clock-61000,status:'In Progress',revision:1,numCourts:1,matchFormat:'first_11_by1',rounds:[{},{}],matches:[first,next,late],unavailablePlayerIds:['h'],results:{}};
window.recoveryHarnessSaves=[];
function App(){
 const [state,setState]=useState({...base,...(params.has('knockout')?{knockoutState}:{}),...(params.has('off')?{restMinutes:0}:{})});
 const save=async next=>{window.recoveryHarnessSaves.push(structuredClone(next));setState({...next,revision:state.revision+1});};
 if(state.knockoutState)return <TournivalKnockout tournament={{name:'Synthetic recovery'}} knockoutState={state.knockoutState} recoveryState={state} isAdmin matchFormat={state.matchFormat} onStartMatch={async(id,court)=>save({...state,knockoutState:{...state.knockoutState,bracket:state.knockoutState.bracket.map(m=>m.id===id?{...m,court,actualMatchStartedAt:Date.now()}:m)}})} />;
 return <TournivalLiveScoring compact state={state} playerMap={names} isAdmin canConfigureRecovery={!params.has('delegated')} onSaveState={save} onMatchCommand={async cmd=>save(applyMatchCommand(state,cmd))}/>;
}
createRoot(document.getElementById('root')).render(<main className="p-3"><App/></main>);

