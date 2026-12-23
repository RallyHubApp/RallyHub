const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
export function interclubRosterFingerprint(rows){
 if(!Array.isArray(rows)||rows.some(p=>!token(p.id))||new Set(rows.map(p=>p.id)).size!==rows.length)throw Error('Roster identity requires review.');
 return JSON.stringify(rows.map(p=>[p.id,p.side??null,p.event_rank??null,p.status??null,p.roster_role??null,!!p.reserve_activated,p.playing_category??null,p.gender??null,p.display_name??null]).sort((a,b)=>a[0].localeCompare(b[0])));
}
