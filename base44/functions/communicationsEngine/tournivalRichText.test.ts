import {renderUpdateBody} from './tournivalRichText.ts';
Deno.test('formatting preserved and hostile markup escaped',()=>{
 const h=renderUpdateBody([{tag:'p',align:'center',runs:[{text:'<script>alert(1)</script>',bold:true,italic:true,underline:true,size:20,color:'#123456',url:'javascript:alert(1)'}]}],'');
 for(const s of ['<strong>','<em>','<u>','20px','#123456','text-align:center','&lt;script&gt;'])if(!h.includes(s))throw Error(s);
 if(h.includes('<script>')||h.includes('javascript:'))throw Error('Unsafe HTML');
});
