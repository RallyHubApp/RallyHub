import sanitizeHtml from 'npm:sanitize-html@2.17.0';
export function safeUpdateHtml(value:string){
 return sanitizeHtml(String(value||'').slice(0,24000),{
 allowedTags:['div','p','br','b','strong','i','em','u','s','span','font','h1','h2','h3','ul','ol','li','a','blockquote'],
 allowedAttributes:{'*':['style','align'],font:['color','size'],a:['href']},
 allowedSchemes:['https','http'],allowProtocolRelative:false,
 allowedStyles:{'*':{'color':[/^#[0-9a-f]{3,8}$/i,/^rgb\(\d+,\s*\d+,\s*\d+\)$/], 'font-size':[/^\d+(px|pt|em|%)$/], 'font-weight':[/^(bold|normal|[1-9]00)$/], 'font-style':[/^(italic|normal)$/], 'text-decoration':[/^(underline|none|line-through)$/], 'text-align':[/^(left|center|right|justify)$/]}}
 });
}
