// Display-only projection for authorised host screens. Public player payloads
// are restricted separately on the server. Keep browser bundles independent of
// the backend function directory (not present in the frontend deploy archive).
export function currentPrizeRecord(draw) {
 if(!draw?.live||!Array.isArray(draw.winners))return null;
 return Object.prototype.hasOwnProperty.call(draw,'currentPrizeOperation')
  ? draw.winners.find(award=>award.operationId===draw.currentPrizeOperation)||null
  : draw.winners.at(-1)||null;
}

export function publicPrizePresentation(draw) {
 const current=currentPrizeRecord(draw);
 return {
  live:draw?.live===true,
  winners:current?[{playerId:current.playerId,at:current.at,revealAt:current.revealAt}]:[],
  prizeNumber:current?draw.winners.indexOf(current)+1:0,
  candidateIds:current&&Array.isArray(draw.spinIds)?draw.spinIds:[],
 };
}

export function prizeRevealDuration(award) {
 const serverDuration=Date.parse(award?.revealAt||'')-Date.parse(award?.at||'');
 return Number.isFinite(serverDuration)?Math.min(15000,Math.max(8000,serverDuration)):8000;
}
