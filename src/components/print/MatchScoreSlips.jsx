import React from 'react';

function Pair({names,side}) {
  return <div className={'rhpp-slip-pair rhpp-slip-pair-'+side}>
    {(names.length?names:['']).map((name,i)=><div className={name.length>23?'rhpp-slip-long-name':undefined} key={i}>{name||'Name to confirm'}</div>)}
  </div>;
}

export default function MatchScoreSlips({fixtures,compactBrand,copyLabel=''}) {
  return <>
    <p className="rhpp-slip-guide">Cut on the dashed lines. Write both scores, get an opponent’s signature and return the slip to the desk.{copyLabel&&<strong> {copyLabel}</strong>}</p>
    <div className="rhpp-slip-grid">
      {fixtures.map(f=><article className="rhpp-slip" key={f.key} aria-label={f.ref} data-match-slip={f.ref}>
        <div className="rhpp-slip-top"><strong>{f.ref}</strong><span>{f.stage}</span><b>Court {f.assignedCourt||'____'}</b></div>
        <div className="rhpp-slip-lineup">
          <Pair names={f.a} side="a" />
          <div className="rhpp-slip-score"><small>Final score</small><div className="rhpp-slip-boxes"><span/><b>:</b><span/></div></div>
          <Pair names={f.b} side="b" />
        </div>
        <div className="rhpp-slip-sign"><span>Opponent signature</span><i/><span className="rhpp-slip-brand" aria-hidden="true">{compactBrand}</span></div>
      </article>)}
    </div>
  </>;
}

// Interclub copies the native pack stylesheet into the print iframe, so keep
// these rules in PrintPackStyles for both the preview and the printed document.
export const matchSlipStyles = `
 .rhpp-slip-guide,.rhpp-slip-grid{font-family:Arial,Helvetica,sans-serif}
 .rhpp-slip-guide{font-size:7.8pt;line-height:1.2;margin:0 0 2mm;color:#294b6d}
 .rhpp-slip-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-content:start;border-top:.25mm dashed #7894aa;border-left:.25mm dashed #7894aa}
 .rhpp-slip{min-width:0;height:27mm;box-sizing:border-box;padding:1.6mm 2.8mm 1.1mm;display:grid;grid-template-rows:4.2mm minmax(0,1fr) 4.7mm;gap:.45mm;border-right:.25mm dashed #7894aa;border-bottom:.25mm dashed #7894aa;break-inside:avoid}
 .rhpp-slip-top{display:grid;grid-template-columns:minmax(0,1fr) auto max-content;gap:1.7mm;align-items:start;border-bottom:.2mm solid #b9d3e4;font-size:7.2pt;line-height:1.02;min-width:0}
 .rhpp-slip-top strong{font-size:8pt;overflow-wrap:anywhere}
 .rhpp-slip-top span,.rhpp-slip-top b{white-space:nowrap}
 .rhpp-slip-lineup{display:grid;grid-template-columns:minmax(0,1fr) 22mm minmax(0,1fr);align-items:center;gap:1.25mm;min-width:0}
 .rhpp-slip-pair{display:grid;gap:.55mm;font-weight:700;font-size:8.7pt;line-height:1.03;overflow-wrap:anywhere;min-width:0}
 .rhpp-slip-pair-b{text-align:right}
 .rhpp-slip-long-name{font-size:7.5pt}
 .rhpp-slip-score{text-align:center}.rhpp-slip-score small{display:block;font-size:6.5pt;font-weight:800;text-transform:uppercase;line-height:1;margin-bottom:.6mm}
 .rhpp-slip-boxes{display:flex;align-items:center;justify-content:center;gap:1.3mm}
 .rhpp-slip-boxes span{display:block;width:8.1mm;height:8.1mm;border:.34mm solid #294b6d;border-radius:.75mm;box-sizing:border-box}
 .rhpp-slip-boxes b{font-size:9pt;line-height:1}
 .rhpp-slip-sign{display:grid;grid-template-columns:max-content minmax(0,1fr) 17mm;gap:1.2mm;align-items:end;line-height:1.1;font-size:6.5pt}
 .rhpp-slip-sign i{height:3.6mm;border-bottom:.22mm solid #52728d}
 .rhpp-slip-brand{display:flex;align-items:center;justify-content:flex-end;height:4.4mm}
 .rhpp-slip-brand .rhpp-brand-small img,.rhpp-slip-brand>img{display:block;width:16mm;max-height:4.4mm;object-fit:contain;object-position:right center}
`;
