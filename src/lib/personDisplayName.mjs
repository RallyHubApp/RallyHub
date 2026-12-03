export function personDisplayName(value){
 if(typeof value!=='string')return value;
 return value.trim().replace(/\s+/gu,' ').split(' ').map(word=>{
  const mixed=/\p{Ll}/u.test(word)&&/\p{Lu}/u.test(word.slice(1));
  if(mixed)return word.replace(/^\p{L}/u,c=>c.toLocaleUpperCase('en-IE'));
  return word.toLocaleLowerCase('en-IE').replace(/(^|[-'’])\p{L}/gu,c=>c.toLocaleUpperCase('en-IE')).replace(/^Mc(\p{L})/u,(_,c)=>'Mc'+c.toLocaleUpperCase('en-IE'));
 }).join(' ');
}
export const displayNameMap=map=>Object.fromEntries(Object.entries(map||{}).map(([id,name])=>[id,personDisplayName(name)]));
