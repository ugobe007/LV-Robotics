import {PROJECT,synchronize,synchronizeFirst,authorizeSync} from './sync.mjs';
import {ORIGIN,preview as communityPreview} from './community-preview.mjs';
const response=(status:number,data:object)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async req=>{
 if(req.method==='OPTIONS'||req.headers.has('x-community-preview')){
  const origin=req.headers.get('origin');
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-community-preview'};
  const reply=(status:number,body:object)=>new Response(JSON.stringify(body),{status,headers});
  if(origin!==ORIGIN)return response(403,{ok:false,code:'origin_denied'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST'||req.headers.get('x-community-preview')!=='1'||req.headers.has('x-newsletter-sync-mode')||req.headers.has('x-newsletter-sync-token'))return reply(403,{ok:false,code:'preview_only'});
  const url=Deno.env.get('SUPABASE_URL'),db=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),anon=Deno.env.get('SUPABASE_ANON_KEY'),key=Deno.env.get('NEWSLETTER_RESEND_CONTACT_KEY');
  if(url!=='https://'+PROJECT+'.supabase.co'||!db||!anon||!key)return reply(503,{ok:false,code:'not_configured'});
  const deadline=Date.now()+90000;
  const read=async(path:string,token?:string,extra:Record<string,string>={})=>{
   if(Date.now()>=deadline)throw Error('deadline');
   const r=await fetch(url+path,{method:'GET',headers:{apikey:token?anon:db,Authorization:token??'Bearer '+db,...extra},redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!r.ok)throw Error('database read failed');
   return {body:await r.json(),headers:r.headers};
  };
  const consent=async()=>{
   if(Date.now()>=deadline)throw Error('deadline');
   const r=await fetch(url+'/rest/v1/rpc/lv_newsletter_sync_consent',{method:'POST',headers:{apikey:db,Authorization:'Bearer '+db,'Content-Type':'application/json'},body:'{}',redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!r.ok)throw Error('consent read failed');return r.json();
  };
  const get=async(path:string)=>{
   if(Date.now()>=deadline)throw Error('deadline');
   await new Promise(r=>setTimeout(r,550));
   const r=await fetch('https://api.resend.com'+path,{method:'GET',headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!r.ok)throw Error('provider read failed');return r.json();
  };
  const body=async()=>{
   if(!req.body)throw Error('missing body');
   const reader=req.body.getReader();let size=0;const chunks:Uint8Array[]=[];
   try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>110000){await reader.cancel();throw Error('body limit');}chunks.push(value);}}finally{reader.releaseLock();}
   const bytes=new Uint8Array(size);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.byteLength;}
   return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  };
  try{const result=await communityPreview({read,consent,get},req.headers.get('authorization')??'',body);return reply(result.status,result.body);}
  catch{return reply(403,{ok:false,code:'admin_required'});}
 }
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

