export const tournivalHttpStatus=e=>Number(e?.response?.status??e?.status??0);
export function yellowRetryAt(error,now=Date.now()){
 const headers=error?.response?.headers;
 const raw=headers?.get?.('retry-after')??headers?.['retry-after'];
 const delay=raw==null?35000:Number.isFinite(Number(raw))?Number(raw)*1000:Date.parse(raw)-now;
 return now+Math.max(1000,Number.isFinite(delay)?delay:35000);
}
export function yellowBusyError(until,now=Date.now()){
 return Object.assign(Error('RallyHub is busy. Keep your score here and retry in '+Math.max(1,Math.ceil((until-now)/1000))+'s.'),{status:429,retryAt:until});
}
