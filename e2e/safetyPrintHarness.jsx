import React from 'react';
import {createRoot} from 'react-dom/client';
import SafetyPrintableReport from '../src/components/safety/SafetyPrintableReport';
const record={id:'UAT-PRINT-001',status:new URLSearchParams(location.search).get('status')||'submitted',description:'Fictional confidential incident',people:[{name:'Fictional person',type:'guest'}]};
createRoot(document.getElementById('root')).render(<><aside>Unrelated dashboard content</aside><div id="safety-print-report"><SafetyPrintableReport record={record}/></div><style>{'@media print {body * {visibility:hidden} #safety-print-report, #safety-print-report * {visibility:visible} #safety-print-report {position:absolute;left:0;top:0;width:100%}}'}</style></>);
