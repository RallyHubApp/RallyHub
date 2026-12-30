export const allowedRatingTopics = new Set(['RATING','RATING_SEED']);
export function validRatingEnvelope(data:any,clientId:string){return !!data&&data.clientId===clientId&&allowedRatingTopics.has(data.event)&&typeof data.message?.duprId==='string';}
// Only an authenticated, provider-validated envelope may reach this helper.
export function playerRatingSnapshot(message:any,previous:string|undefined,nowMs=Date.now()){
 const raw=message?.timestamp;
 let time=typeof raw==='number'?(raw<1e12?raw*1000:raw):typeof raw==='string'?Date.parse(raw):NaN;
 if(!Number.isFinite(time)||time<=0||time>nowMs+300000)return null;
 const old=previous?Date.parse(previous):NaN;
 if(Number.isFinite(old)&&time<=old)return null;
 const r=message?.rating;
 if(!r||typeof r!=='object'||!('singles' in r)&&!('doubles' in r))return null;
 const read=(v:any)=>v==null||v===''?null:(typeof v==='number'||typeof v==='string')&&Number.isFinite(Number(v))&&Number(v)>=1&&Number(v)<=8?Number(v):NaN;
 const singles=read(r.singles),doubles=read(r.doubles);
 if(Number.isNaN(singles)||Number.isNaN(doubles))return null;
 return {singles,doubles,observedAt:new Date(time).toISOString()};
}
