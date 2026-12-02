import React,{useId} from 'react';
export default function PhotoMedal({asset,rank}){
 const id=useId().replace(/:/g,''),m=asset.medals[rank-1];
 const {cx,cy,r,top}=m;
 return <svg viewBox={`${cx-r-2} ${top} ${2*r+4} ${cy+r-top+2}`} className="w-full h-auto drop-shadow-md" aria-hidden="true"><defs><clipPath id={id}><circle cx={cx} cy={cy} r={r}/><path d={`M${cx-36} ${top} L${cx+36} ${top} L${cx+42} ${cy-r+13} L${cx-42} ${cy-r+13}Z`}/></clipPath></defs><image href={asset.source} width="1296" height="1183" preserveAspectRatio="none" clipPath={'url(#'+id+')'}/></svg>
}
