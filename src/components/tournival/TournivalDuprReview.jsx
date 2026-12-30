import React from 'react';
import DuprFormatUatPanel from '@/components/profile/DuprFormatUatPanel';
export default function TournivalDuprReview({tournament}){
 if(tournament?.rehearsalEventId)return <p className="text-sm">Rehearsal results are never sent to DUPR.</p>;
 if(!tournament?.id||!tournament?.tenant_id||!tournament?.host_club_id)return <p className="text-sm">Verified event scope required.</p>;
 return <DuprFormatUatPanel kind="TOURNIVAL" eventId={tournament.id} tenantId={tournament.tenant_id} clubId={tournament.host_club_id}/>;
}
