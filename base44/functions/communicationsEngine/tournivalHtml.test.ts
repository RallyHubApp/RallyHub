import {safeUpdateHtml} from './tournivalHtml.ts';
Deno.test('preserves selected text formatting and lists',()=>{const h=safeUpdateHtml('<div>Hello <b>player</b></div><ul><li>Bring shoes</li></ul>');if(!h.includes('<b>player</b>')||!h.includes('<li>Bring shoes</li>'))throw Error(h)});
Deno.test('removes unsafe HTML',()=>{const h=safeUpdateHtml('<script>alert(1)</script><a href="javascript:alert(1)" onclick="alert(1)">link</a><img src=x onerror=alert(1)>');if(/script|onclick|onerror|<img|javascript/i.test(h))throw Error(h)});
