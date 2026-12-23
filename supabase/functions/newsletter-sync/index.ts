import {PROJECT,synchronize,synchronizeFirst,authorizeSync} from './sync.mjs';
const response=(status:number,data:object)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async req=>{
 const expected=Deno.env.get('NEWSLETTER_SYNC_TOKEN')??'';
 const state=Deno.env.get('NEWSLETTER_SYNC_APPLY')??'';
 const mode=req.headers.get('x-newsletter-sync-mode');
 const denied=authorizeSync(req.method,req.headers.get('x-newsletter-sync-token')??'',expected,mode,state);
 if(denied)return response(denied.status,{ok:false,code:denied.code});
 const url=Deno.env.get('SUPABASE_URL'),db=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),key=Deno.env.get('NEWSLETTER_RESEND_CONTACT_KEY');
 if(url!=='https://'+PROJECT+'.supabase.co'||!db||!key)return response(503,{ok:false,code:'not_configured'});
 const deadline=Date.now()+90000;
 const call=async (url:string,method:string,headers:Record<string,string>,body?:object)=>{
  if(Date.now()>=deadline)throw new Error('deadline');
  const r=await fetch(url,{method,headers:{...headers,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw new Error('upstream error');
  return r.json();
 };
 const rpc=(name:string,body:object={})=>call(url+'/rest/v1/rpc/lv_newsletter_sync_'+name,'POST',{apikey:db,Authorization:'Bearer '+db},body);
 const api=async(method:string,path:string,body?:object)=>{
  await new Promise(r=>setTimeout(r,550)); // below default two requests/second
  return call('https://api.resend.com'+path,method,{Authorization:'Bearer '+key},body);
 };
 const lease_token=crypto.randomUUID();let locked=false;
 try{
  if(mode==='apply'||mode==='first'){locked=await rpc('lock',{lease_token})===true;if(!locked)return response(409,{ok:false,code:'busy'});}
  const consent=()=>rpc('consent');
  const result=mode==='first'?await synchronizeFirst(api,consent,deadline):await synchronize(api,consent,mode==='apply',deadline);
  return response(200,{ok:true,...result});
 }catch{return response(503,{ok:false,code:'sync_incomplete'});}
 finally{if(locked){try{await rpc('unlock',{lease_token});}catch{/* lease expires; no retry */}}}
});

