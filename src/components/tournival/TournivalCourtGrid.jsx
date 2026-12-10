import React from 'react';

const columns={
 1:'grid-cols-1',
 2:'grid-cols-1 sm:grid-cols-2',
 3:'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3',
 4:'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4',
};

// Same responsive court layout in preparation and in live scoring.
export default function TournivalCourtGrid({numCourts,children}){
 const limit=Math.min(4,Math.max(1,Math.trunc(Number(numCourts)||1)));
 return <div data-testid="tournival-court-grid" className={'grid gap-3 '+columns[limit]}>{children}</div>;
}
