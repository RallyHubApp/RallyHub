export const PRIZE_REVEAL_MS=8000;

export function currentPrizeRecord(draw:any) {
 if(!draw?.live||!Array.isArray(draw.winners))return null;
 return Object.prototype.hasOwnProperty.call(draw,'currentPrizeOperation')
  ? draw.winners.find((award:any)=>award.operationId===draw.currentPrizeOperation)||null
  : draw.winners.at(-1)||null;
}

export function publicPrizePresentation(draw:any) {
 const current=currentPrizeRecord(draw);
 return {
  live:draw?.live===true,
  winners:current?[{playerId:current.playerId,at:current.at,revealAt:current.revealAt}]:[],
  prizeNumber:current?draw.winners.indexOf(current)+1:0,
  candidateIds:current&&Array.isArray(draw.spinIds)?draw.spinIds:[],
 };
}
