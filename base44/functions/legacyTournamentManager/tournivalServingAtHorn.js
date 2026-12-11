// Exact King of the Court serving-side-at-horn decision, without adding a point.
// Kept identical in the two independently bundled Base44 function directories.
export const TIMED_SERVING_TIEBREAK='timed_serving_tiebreak';
export const isTournivalTimedMode=format=>format==='timed_10'||format==='timed_15';
export const isServingSide=side=>side==='A'||side==='B';
export const hasTournivalTieDecision=result=>result?.method===TIMED_SERVING_TIEBREAK&&
 Number.isInteger(result.scoreA)&&result.scoreA>=0&&result.scoreA===result.scoreB&&
 isServingSide(result.servingSideAtHorn)&&result.winner===result.servingSideAtHorn;
export function resolveTournivalResult(scoreA,scoreB,format,servingSideAtHorn){
 const a=Number(scoreA), b=Number(scoreB);
 if(a!==b)return {scoreA:a,scoreB:b,winner:a>b?'A':'B'};
 if(!isTournivalTimedMode(format)||!isServingSide(servingSideAtHorn))return null;
 return {scoreA:a,scoreB:b,winner:servingSideAtHorn,method:TIMED_SERVING_TIEBREAK,servingSideAtHorn};
}
