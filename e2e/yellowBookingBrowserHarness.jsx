import React from 'react';
import {createRoot} from 'react-dom/client';
import MemberPlay from '@/pages/MemberPlay';
import {YellowMemberBookingAdmin} from '@/components/ccc/YellowMemberBooking';
import '@/index.css';

const q=new URLSearchParams(location.search);
const url=location.pathname;
createRoot(document.getElementById('fixture')).render(q.has('player')?<MemberPlay/>:
  <YellowMemberBookingAdmin initialRoom={q.get('booking-rehearsal')||''} baseAdmin={url} basePlayer={url}/>);
