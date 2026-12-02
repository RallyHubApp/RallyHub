import React,{useId} from 'react';
export default function PodiumMedal({rank}){
 const id=useId().replace(/:/g,'');
 const colours=[['#fff5b4','#e4b329','#98630b'],['#ffffff','#b8c5d2','#68798c'],['#ffe0b9','#c9864e','#81421f']][rank-1];
 return <svg viewBox="0 0 76 100" className="w-full h-auto" aria-hidden="true"><defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop stopColor={colours[0]}/><stop offset=".48" stopColor={colours[1]}/><stop offset="1" stopColor={colours[2]}/></linearGradient></defs><path d="M12 2h22l19 43-16 10z" fill="#183d69"/><path d="M42 2h22L40 55 23 45z" fill="#295d96"/><path d="M20 2h5l20 45-5 3zM51 2h5L34 50l-5-3z" fill="#f1f5f9"/><rect x="30" y="39" width="16" height="13" rx="3" fill={colours[2]}/><circle cx="38" cy="70" r="28" fill={'url(#'+id+')'} stroke={colours[2]} strokeWidth="2"/><circle cx="38" cy="70" r="22" fill="none" stroke={colours[0]} strokeWidth="1.5"/><path d="M21 57a22 22 0 0 1 25-8" stroke="white" strokeOpacity=".8" strokeWidth="2" fill="none"/><text x="38" y="79" textAnchor="middle" fontSize="27" fontWeight="900" fill={colours[2]}>{rank}</text></svg>
}
