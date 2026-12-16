import React from 'react';
import {createRoot} from 'react-dom/client';
import MemberPlay from '@/pages/MemberPlay';
import ClubCommandCentre from '@/pages/ClubCommandCentre';
import '@/index.css';

async function api(path,body) {
  const response=await fetch('/__journey4_rehearsal/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  if(!response.ok)throw Error(response.status===409?'The session changed. Check the latest places and try again.':'This rehearsal view is unavailable.');
  return response.json();
}
const client={snapshot:()=>api('snapshot'),respond:body=>api('respond',body)};
const admin=new URLSearchParams(location.search).get('view')==='command-centre';
createRoot(document.getElementById('fixture')).render(admin?<ClubCommandCentre rehearsalClient={client}/>:<MemberPlay rehearsalClient={client}/>);
