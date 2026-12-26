// The server owns session expiry and revocation. A logout/clear instruction
// is a one-shot URL event, never a persistent preference.
export function consumeAccessTokenClear(location,history,storage){
 const url=new URL(location.href);
 const clear=url.searchParams.get('clear_access_token')==='true';
 try{storage.removeItem('base44_clear_access_token');}catch{}
 if(clear){for(const key of ['base44_access_token','token'])try{storage.removeItem(key);}catch{}}
 if(url.searchParams.has('clear_access_token')){
  url.searchParams.delete('clear_access_token');history.replaceState(null,'',url.pathname+url.search+url.hash);
 }
 return clear;
}
export function loginOutcome(result){
 if(result?.mfa_session_token&&typeof result.mfa_session_token==='string'&&(result.next_step==='enroll'||Array.isArray(result.mfa_methods)&&result.mfa_methods.length&&result.mfa_methods.every(x=>['totp','sms'].includes(x))))return 'challenge';
 if(result?.mfa_required||result?.mfa_session_token)return 'invalid';
 return typeof result?.access_token==='string'&&result.access_token.length>0?'signed_in':'invalid';
}
