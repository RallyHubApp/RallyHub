// Retry the identical operation once, never a reconstructed sporting state.
export async function reliableTournivalSave(send,payload,{sleep=ms=>new Promise(r=>setTimeout(r,ms)),retryRateLimit=true}={}){
 for(let attempt=0;;attempt++){
  try{
   const response=await send(payload);
   if(response?.data?.error){const e=new Error(response.data.error);e.status=response.status||response.data.status||400;throw e;}
   return response;
  }catch(e){
   const status=e?.response?.status||e?.status;
   if(attempt||(!retryRateLimit&&Number(status)===429)|| (status&&status!==429&&status!==408&&status<500))throw e;
   const headers=e?.response?.headers;
   const raw=headers?.['retry-after']??headers?.get?.('retry-after');
   const numeric=Number(raw);
   const retryAfter=raw==null? (status===429?35:2) : Number.isFinite(numeric)?numeric:Math.max(0,(Date.parse(raw)-Date.now())/1000); 
   await sleep(Math.max(2000,Number.isFinite(retryAfter)?retryAfter*1000:0));
  }
 }
}
