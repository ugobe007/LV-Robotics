import {PROJECT,synchronize} from './sync.mjs';
const response=(status:number,data:object)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
function equal(a:string,b:string){if(a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0;}
Deno.serve(async req=>{
 if(req.method!=='POST')return response(405,{ok:false,code:'post_required'});
 const token=Deno.env.get('NEWSLETTER_SYNC_TOKEN')??'';
 if(!/^[a-f0-9]{64}$/.test(token)||!equal(req.headers.get('x-newsletter-sync-token')??'',token))return response(403,{ok:false,code:'forbidden'});
 const mode=req.headers.get('x-newsletter-sync-mode');
 if(mode!=='preview'&&mode!=='apply')return response(400,{ok:false,code:'invalid_mode'});
 if(mode==='apply'&&Deno.env.get('NEWSLETTER_SYNC_APPLY')!=='enabled')return response(403,{ok:false,code:'apply_disabled'});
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
  if(mode==='apply'){locked=await rpc('lock',{lease_token})===true;if(!locked)return response(409,{ok:false,code:'busy'});}
  const result=await synchronize(api,()=>rpc('consent'),mode==='apply',deadline);
  return response(200,{ok:true,...result});
 }catch{return response(503,{ok:false,code:'sync_incomplete'});}
 finally{if(locked){try{await rpc('unlock',{lease_token});}catch{/* lease expires; no retry */}}}
});
