import React,{useState} from 'react';
import {Button} from '@/components/ui/button';
import {previewSessionGroupMatches} from '../../../base44/shared/sessionGroupRosterPreview.mjs';
import {confirmedSpondInviteList} from '../../../base44/shared/sessionGroupSpondSource.mjs';

// Intentionally synthetic, synchronous-memory reads only. Do not bind a service
// client to this browser component. The real preview belongs in an authenticated function.
const scope={tenant_id:'rehearsal',club_id:'clare'};
const actor={authenticated:true,superAdmin:true,mode:'yellow',tenantId:scope.tenant_id,clubId:scope.club_id,season:'rehearsal'};
const groupId='draft-ennistymon';
const occurrences=['wed7','wed8'];
const bindings=occurrences.map((occurrenceId,index)=>({...scope,group_id:groupId,occurrenceId,
 spondEventId:'demo-event-'+index,spondGroupId:'demo-spond',startsAt:'2027-01-06T'+(19+index)+':00:00Z'}));
const people=['01','02'].map(id=>({...scope,id,primary_email:'demo'+id+'@example.test',mobile:'08712345'+id}));
const snapshot=(b)=>confirmedSpondInviteList({
 id:b.spondEventId,startTimestamp:b.startsAt,
 invitedMemberIds:b.occurrenceId==='wed7'?['01']:['01','02','unmatched'],
 recipients:{group:{id:b.spondGroupId},members:people.map(p=>({memberId:p.id,email:p.primary_email,mobile:p.mobile}))},
},b);
const page=items=>({items,has_more:false});
const readers={
 draftGroup:async()=>({...scope,id:groupId,active:false}),
 sourceBindings:async()=>bindings,
 confirmedInviteList:async(_,binding)=>snapshot(binding),
 memberships:async()=>page(people.map(({id})=>({...scope,id:'membership-'+id,person_id:id,membership_season:actor.season,relationship_type:'member',membership_status:'paid_active'}))),
 people:async()=>page(people),identityLinks:async()=>page([]),
};

export default function YellowSessionGroupPreview(){
 const [summary,setSummary]=useState(null), [error,setError]=useState(''), [pending,setPending]=useState(false);
 const preview=async()=>{
  setPending(true);setError('');setSummary(null);
  try{setSummary(await previewSessionGroupMatches({actor,selectors:{groupId,occurrenceIds:occurrences},readers}));}
  catch{setError('The practice comparison couldn’t be loaded. Try again.');}
  finally{setPending(false);}
 };
 return <section className="space-y-3 rounded-xl border p-4" aria-label="Session group preview">
   <h2 className="text-lg font-bold">Preview session group matching</h2>
   <p className="text-sm">Practice only. Compare the Wednesday 7pm and 8pm invite lists for Ennistymon as one group. No lists are saved or sent.</p>
   <Button variant="outline" type="button" className="min-h-11" disabled={pending} onClick={preview}>{pending?'Comparing lists…':'Compare practice invite lists'}</Button>
   {error&&<p role="alert">{error}</p>}
   {summary&&<dl className="grid gap-2 text-sm sm:grid-cols-2" aria-live="polite">
    <div><dt>Source sessions</dt><dd className="font-semibold">{summary.sourceCount}</dd></div>
    <div><dt>Matched people</dt><dd className="font-semibold">{summary.matchedPeople}</dd></div>
    <div><dt>Needs review</dt><dd className="font-semibold">{summary.needsReview}</dd></div>
    <div><dt>Repeat invites counted once</dt><dd className="font-semibold">{summary.duplicateInvitations}</dd></div>
   </dl>}
 </section>;
}
