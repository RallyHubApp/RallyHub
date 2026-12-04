import React,{useId} from 'react';
export default function PhotoMedal({asset,rank}){
 const id=useId().replace(/:/g,''),m=asset.medals[rank-1];
 const {cx,cy,r,top}=m;
 return <svg viewBox={`${cx-r-2} ${top} ${2*r+4} ${cy+r-top+2}`} className="w-full h-auto drop-shadow-md" aria-hidden="true"><defs><clipPath id={id}><circle cx={cx} cy={cy} r={r}/><path d={`M${cx-36} ${top} L${cx+36} ${top} L${cx+42} ${cy-r+13} L${cx-42} ${cy-r+13}Z`}/></clipPath>{rank===1&&<radialGradient id={id+"fastener"} cx="35%" cy="28%" r="75%"><stop offset="0" stopColor="#fff5b4"/><stop offset=".45" stopColor="#e9bd48"/><stop offset="1" stopColor="#8c5b0d"/></radialGradient>}</defs><image href={asset.source} width="1296" height="1183" preserveAspectRatio="none" clipPath={'url(#'+id+')'}/>{rank===1&&<circle data-medal-fastener="gold" cx={cx} cy={cy-r-9} r={13} fill={'url(#'+id+'fastener)'} stroke="#9c701b" strokeWidth={1.5}/>}</svg>
}
