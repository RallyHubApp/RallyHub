import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import MemberPlay from '@/pages/MemberPlay';
import '@/index.css';
const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
createRoot(document.getElementById('fixture')).render(<QueryClientProvider client={client}><main className="p-3"><MemberPlay/></main></QueryClientProvider>);
