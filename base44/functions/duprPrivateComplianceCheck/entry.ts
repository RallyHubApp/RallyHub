import {createClientFromRequest} from 'npm:@base44/sdk@0.8.48';
import {runPrivateCompliance} from '../duprIntegration/privateComplianceRunner.ts';
/** Private branch diagnostic. All checks use in-memory fake records only. */
Deno.serve(async req=>{
 if(req.method!=='POST')return Response.json({success:false,error:'POST required'},{status:405});
 const b=createClientFromRequest(req),user=await b.auth.me().catch(()=>null);
 if(user?.role!=='admin')return Response.json({success:false,error:'Super Admin required'},{status:403});
 const result=await runPrivateCompliance();
 return Response.json(result,{status:result.success?200:409,headers:{'Cache-Control':'no-store'}});
});
