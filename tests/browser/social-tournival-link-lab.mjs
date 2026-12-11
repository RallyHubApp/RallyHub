/* Private, loopback-only rehearsal. It has no Base44 client, production route, or tenant data. */
import {createServer} from 'node:http';
import {randomBytes,createHash} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {DEFAULT_SOCIAL,makeSocialSetup,startSocialWave,finishSocialWave,socialTable,socialPodium} from '../../src/lib/socialTournivalExperience.mjs';
import {RALLYHUB_BRAND as brand} from '../../src/lib/rallyhubBrand.js';
const token=()=>randomBytes(24).toString('base64url');
const digest=text=>createHash('sha256').update(text||'').digest('hex');
const e=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const logo=readFileSync(new URL('../../public'+brand.primary,import.meta.url));
const json=(res,status,value)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','referrer-policy':'same-origin'});res.end(JSON.stringify(value));};
const html=(res,status,title,body)=>{res.writeHead(status,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'same-origin','x-frame-options':'DENY'});res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e(title)}</title><style>:root{color:${brand.navy};font:16px system-ui;background:#f4f7f9}body{max-width:825px;margin:0 auto;padding:20px}header{margin-bottom:20px}img{width:min(230px,75vw);height:auto}section{background:white;border:1px solid #dfe6eb;border-radius:12px;padding:14px;margin:10px 0}label{display:block;margin:8px 0}input,textarea,select{box-sizing:border-box;max-width:100%;margin-left:5px;padding:6px;border:1px solid #bcc8d0;border-radius:5px}textarea{display:block;width:100%;margin:0}button{background:${brand.green};color:white;padding:10px 15px;border:0;border-radius:8px;font:inherit;cursor:pointer}a{color:${brand.green}}li{margin:8px 0}small{display:block;color:#304669}article{padding:9px 0;border-top:1px solid #e6ecf0}</style><header><img src="/brand-mark" alt="RallyHub"><small>Social Tournival · Private rehearsal</small></header><main><h1>${e(title)}</h1>${body}</main></html>`);};
async function input(req){let s='';for await(const chunk of req){s+=chunk;if(s.length>15000)throw Error('Request too large');}const c=String(req.headers['content-type']||'');if(c.includes('application/json'))return JSON.parse(s||'{}');return Object.fromEntries(new URLSearchParams(s));}
function visible(state){
 if(!state)return {title:'Waiting for the organiser',playing:false,rounds:[],standings:[],medals:[]};
 const side=ids=>ids.map(id=>state.guests[id]);
 return {title:state.settings.name,playing:!!state.current,rounds:state.waves.map((w,i)=>({title:w.title,active:i===state.index&&!!state.current,courts:w.courts.map(m=>({court:m.court,teams:[side(m.teamA),side(m.teamB)],score:m.result?[m.result.scoreA,m.result.scoreB]:null}))})),standings:socialTable(state).map(({name,wins,played})=>({name,wins,played})),medals:socialPodium(state)};
}
const publicBody=p=> (p.medals.length?`<section><h2>Medal podium</h2>${p.medals.map(m=>`<p><b>${e(m.medal)}</b> ${e(m.names.join(' & '))}</p>`).join('')}</section>`:'')+
 p.rounds.map(w=>`<section><h2>${e(w.title)}</h2>${w.active?'<p>In play</p>':''}${w.courts.map(m=>`<article><b>Court ${m.court}</b><p>${e(m.teams[0].join(' & '))} vs ${e(m.teams[1].join(' & '))}</p>${m.score?`<p class="score">${m.score[0]}–${m.score[1]}</p>`:''}</article>`).join('')}</section>`).join('')+
 (p.standings.length?`<section><h2>Standings</h2><ol>${p.standings.map(m=>`<li>${e(m.name)} · ${m.wins} won · ${m.played} played</li>`).join('')}</ol></section>`:'');
function hostBody(event,path){
 const s=event.state, rev=`<input type="hidden" name="revision" value="${event.revision}">`;
 if(!s)return `<form method="post" action="${e(path)}/setup">${rev}<section><h2>Set up your event</h2><label>Event name <input name="name" value="Family Tournival" required></label><label>Guest names<textarea name="names" rows="10" required>${e(DEFAULT_SOCIAL.names)}</textarea></label><label>Courts <input name="courts" type="number" min="2" max="4" value="2"></label><label>Games per player <input name="games" type="number" min="2" max="6" value="4"></label><label>Knockout <select name="knockoutPairs"><option value="4">Semi-finals and medals</option><option value="2">Straight final</option><option value="8">Quarter-finals and medals</option></select></label><label>Scoring <select name="format"><option value="timed">Timed</option><option value="first_11_by1">First to 11, win by one</option><option value="first_11_by2">First to 11, win by two</option></select></label><label>Start <input name="start" type="time" value="14:00"></label><label>Optional finish <input name="end" type="time" value="16:00"></label><button>Create draw</button></section></form>`;
 const wave=s.waves[s.index];
 const controls=s.done?'':s.current?`<form method="post" action="${e(path)}/finish">${rev}<section><h2>Record wave scores</h2>${wave.courts.map((m,i)=>`<article><h3>Court ${m.court}</h3><label>Team A score <input name="a${i}" type="number" min="0" max="99" required></label><label>Team B score <input name="b${i}" type="number" min="0" max="99" required></label><label>Serving at the whistle (ties only) <select name="s${i}"><option value="">Choose if tied</option><option value="A">Team A</option><option value="B">Team B</option></select></label></article>`).join('')}<button>Save wave scores</button></section></form>`:`<form method="post" action="${e(path)}/start">${rev}<section><label>Next wave minutes <input name="minutes" type="number" min="2" max="60" value="${s.settings.minutes}"></label><button>Start this wave</button></section></form>`;
 return `<div><a id="player-link" href="/play/${e(event.playerLink)}">Open read-only player view</a> <button type="button" id="copy-player">Copy player link</button><small id="copy-status" role="status"></small></div><script>document.getElementById("copy-player").onclick=async()=>{const s=document.getElementById("copy-status");try{await navigator.clipboard.writeText(document.getElementById("player-link").href);s.textContent="Player link copied";}catch{s.textContent="Right-click the player link and choose Copy link address."}}</script>`+controls+publicBody(visible(s));
}
export async function makeSocialLinkLab({storePath,now=Date.now}){
 const events=new Map(),sessionByHash=new Map();
 function save(){const temp=storePath+'.tmp';writeFileSync(temp,JSON.stringify([...events]),{mode:0o600});renameSync(temp,storePath);}
 try{for(const [id,event] of JSON.parse(readFileSync(storePath,'utf8')))events.set(id,event);}catch(err){if(err.code!=='ENOENT')throw err;}
 function account(id){const session=token();sessionByHash.set(digest(session),String(id));return session;}
 function fixture(accountId,{ttl=60000,hostTtl=7200000,playerTtl=3600000}={}){
  const id='ev-'+token(), invite=token(), link=token();
  events.set(id,{id,accountId,inviteHash:digest(invite),inviteExpiry:now()+ttl,hostExpiry:now()+hostTtl,playerLink:link,playerHash:digest(link),playerExpiry:now()+playerTtl,revoked:false,claimed:false,revision:0,state:null});
  save();return {id,invite,link};
 }
 let origin;
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname,method=req.method;
  const authCookie=String(req.headers.cookie||'').match(/(?:^|;\s*)lab_session=([\w-]+)(?:;|$)/)?.[1];
  const principal=sessionByHash.get(digest(authCookie));
  const problem=(status,message)=>html(res,status,'Social Tournival',`<p role="alert">${e(message)}</p>`);
  const redirect=location=>{res.writeHead(303,{'location':location,'cache-control':'no-store','referrer-policy':'same-origin'});res.end();};
  try{
   if(path==='/brand-mark'&&method==='GET'){res.writeHead(200,{'content-type':'image/png'});res.end(logo);return;}
   if(method==='POST'&&req.headers.origin!==origin){return json(res,403,{error:'Invalid rehearsal origin'});}
   let m=path.match(/^\/invite\/([\w-]+)$/);
   if(m){
    if(!principal)return problem(401,'Sign in to the account that was invited.');
    const ev=[...events.values()].find(x=>x.inviteHash===digest(m[1])&&x.accountId===principal&&!x.claimed&&!x.revoked&&x.inviteExpiry>now());
    if(!ev)return problem(404,'This invitation is unavailable.');
    if(method==='GET')return html(res,200,'Organiser invitation',`<form method="post" action="${e(path)}"><button>Open organiser controls</button></form>`);
    if(method!=='POST')return json(res,405,{error:'Method not allowed'});
    ev.claimed=true;save();return redirect('/host/'+ev.id);
   }
   m=path.match(/^\/play\/([\w-]+)(\/feed)?$/);
   if(m){
    if(method!=='GET')return json(res,405,{error:'Player view is read only'});
    const ev=[...events.values()].find(x=>x.playerHash===digest(m[1])&&x.playerExpiry>now()&&!x.revoked&&x.claimed);
    if(!ev)return problem(404,'This player link is unavailable.');
    const view=visible(ev.state);
    if(m[2])return json(res,200,view);
    return html(res,200,view.title,`<small>Read-only player view</small><div id="board">${publicBody(view)}</div><script>
    setInterval(async()=>{try{const r=await fetch(location.href,{cache:'no-store'});const d=new DOMParser().parseFromString(await r.text(),'text/html');if(!r.ok){location.reload();return;}const b=d.getElementById('board');if(b&&b.innerHTML!==document.getElementById('board').innerHTML){document.getElementById('board').innerHTML=b.innerHTML;document.querySelector('h1').textContent=d.querySelector('h1').textContent;}}catch{}},800)
    </script>`);
   }
   m=path.match(/^\/host\/([\w-]+)(?:\/(setup|start|finish))?$/);
   if(m){
    if(!principal)return problem(401,'Sign in to the account that was invited.');
    const ev=events.get(m[1]);
    if(!ev||ev.accountId!==principal||!ev.claimed||ev.revoked||ev.hostExpiry<=now())return problem(404,'This organiser view is unavailable.');
    const host='/host/'+ev.id;
    if(method==='GET'&&!m[2])return html(res,200,ev.state?.settings.name||'Social Tournival',hostBody(ev,host));
    if(method!=='POST'||!m[2])return json(res,405,{error:'Method not allowed'});
    const b=await input(req);
    if(String(b.revision)!==String(ev.revision))return problem(409,'This event changed. Reload and try again.');
    if(m[2]==='setup'&&!ev.state){
     const settings=Object.fromEntries(['name','names','courts','games','knockoutPairs','format','start','end'].filter(k=>Object.hasOwn(b,k)).map(k=>[k,String(b[k])]));
     if((settings.name||'').length>90)throw Error('Event name is too long.');
     ev.state=makeSocialSetup({...DEFAULT_SOCIAL,...settings},ev.id);
    }else if(m[2]==='start'&&ev.state)ev.state=startSocialWave(ev.state,b.minutes,now());
    else if(m[2]==='finish'&&ev.state){
     const wave=ev.state.waves[ev.state.index],scores=Object.fromEntries((wave?.courts||[]).map((court,i)=>[court.id,{a:b['a'+i],b:b['b'+i],serving:b['s'+i]}]));
     ev.state=finishSocialWave(ev.state,scores);
    }else return problem(409,'That event action is not available.');
    ev.revision++;save();return redirect(host);
   }
   return problem(404,'This rehearsal link is unavailable.');
  }catch(err){return problem(422,err.message||'Unable to complete that action.');}
 });
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
 origin='http://127.0.0.1:'+server.address().port;
 return {origin,account,fixture,revoke(id){const event=events.get(id);if(event){event.revoked=true;save();}},close:()=>new Promise(ok=>server.close(ok))};
}
