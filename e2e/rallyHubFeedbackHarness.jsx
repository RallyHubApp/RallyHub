import React from 'react';
import {createRoot} from 'react-dom/client';
import RallyHubQuickPolls from '@/components/communications/RallyHubQuickPolls';
import '@/index.css';

const manager=new URLSearchParams(location.search).get('manager')==='yes';
const request=async input=>{
 const r=await fetch('/__yellow_club_feedback__',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
 return r.json();
};
createRoot(document.getElementById('fixture')).render(<main className="p-3"><RallyHubQuickPolls request={request} manager={manager}/></main>);
