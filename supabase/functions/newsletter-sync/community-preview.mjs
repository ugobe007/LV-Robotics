import {PROJECT,SEGMENT,NAME,pages} from './sync.mjs';
export const ORIGIN='https://www.lvrobotics.org';
export const ROSTER_SHA='c2ee315bfa683d6677045495e6e2d7ea116588a3f65717c8bd4e935fd0939cb9';
const require=(ok)=>{if(!ok)throw Error('incomplete');};
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const email=v=>{require(typeof v==='string'&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));return v.toLowerCase();};
const list=v=>{require(Array.isArray(v));const s=new Set(v.map(email));require(s.size===v.length);return s;};
const count=v=>{require(typeof v==='string'&&/^\d+$/.test(v));const n=Number(v);require(Number.isSafeInteger(n)&&n<=10000);return n;};
export async function digest(v){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),x=>x.toString(16).padStart(2,'0')).join('');}
export async function checkedRoster(body, expected=ROSTER_SHA){
 require(body&&Object.keys(body).sort().join(',')==='emails'&&Array.isArray(body.emails)&&body.emails.length===379);
 const s=list(body.emails);require(body.emails.every(e=>e===email(e))&&await digest([...s].sort().join('\n'))===expected);
 return s;
}
export async function authorized(read, token){
 if(!/^Bearer [A-Za-z0-9._-]{20,8192}$/.test(token))return false;
 const {body:u}=await read('/auth/v1/user',token);
 if(!uuid(u?.id)||u.role!=='authenticated'||u.is_anonymous!==false||typeof u.email_confirmed_at!=='string'||!u.email_confirmed_at||u.deleted_at||u.banned_until&&Date.parse(u.banned_until)>Date.now())return false;
 const {body:roles}=await read('/rest/v1/admin_users?select=role&user_id=eq.'+u.id,token);
 return Array.isArray(roles)&&roles.length===1&&roles[0].role==='super_admin';
}
export async function databaseSnapshot(read, consent){
 let total=null, found=0;const accounts=new Set(), ids=new Set();
 for(let p=1;p<=101;p++){
  const {body,headers}=await read('/auth/v1/admin/users?page='+p+'&per_page=100');
  const n=count(headers.get('x-total-count'));
  if(total===null)total=n;
  require(n===total&&Array.isArray(body?.users)&&body.users.length===Math.min(100,total-found));
  for(const u of body.users){require(uuid(u.id)&&!ids.has(u.id));ids.add(u.id);if(u.email!==null&&u.email!==undefined&&u.email!=='')accounts.add(email(u.email.trim()));}
  found+=body.users.length;if(found===total)break;
 }
 require(found===total);
 let prefTotal=null;const declined=new Set(), prefs=new Set();
 for(let offset=0;offset<=10000;offset+=100){
  const {body,headers}=await read('/rest/v1/newsletter_preferences?select=user_id,subscribed,email_at_consent&order=user_id.asc&limit=100&offset='+offset,undefined,{'Prefer':'count=exact'});
  const m=/^(?:\d+-\d+|\*)\/(\d+)$/.exec(headers.get('content-range')||'');require(m);
  const n=count(m[1]);if(prefTotal===null)prefTotal=n;
  require(n===prefTotal&&Array.isArray(body)&&body.length===Math.min(100,prefTotal-offset));
  for(const p of body){require(uuid(p.user_id)&&ids.has(p.user_id)&&!prefs.has(p.user_id)&&typeof p.subscribed==='boolean');prefs.add(p.user_id);const e=email(p.email_at_consent);if(!p.subscribed)declined.add(e);}
  if(prefs.size===prefTotal)break;
 }
 require(prefs.size===prefTotal);
 const raw=await consent();require(raw?.project===PROJECT);
 const opted=list(raw.emails);require([...opted].every(e=>accounts.has(e)&&!declined.has(e)));
 return {accounts:[...accounts].sort(),opted:[...opted].sort(),declined:[...declined].sort()};
}
export async function providerSnapshot(get){
 const api=(method,path)=>{require(method==='GET');return get(path);};
 const s=await get('/segments/'+SEGMENT);require(s?.id===SEGMENT&&s.name===NAME);
 const global=new Map(), segment=new Set(), suppressed=new Set();
 for(const c of await pages(api,'/contacts')){const e=email(c.email);require(!global.has(e)&&uuid(c.id)&&typeof c.unsubscribed==='boolean');global.set(e,[c.id,c.unsubscribed]);}
 for(const c of await pages(api,'/segments/'+SEGMENT+'/contacts')){const e=email(c.email);require(!segment.has(e)&&global.get(e)?.[0]===c.id&&global.get(e)?.[1]===c.unsubscribed);segment.add(e);}
 for(const c of await pages(api,'/suppressions')){const e=email(c.email);require(!suppressed.has(e));suppressed.add(e);}
 return {global:[...global].sort(([a],[b])=>a.localeCompare(b)),segment:[...segment].sort(),suppressed:[...suppressed].sort()};
}
export function plan(meetup,db,provider){
 const accounts=new Set(db.accounts),opted=new Set(db.opted),declined=new Set(db.declined),contacts=new Map(provider.global),segment=new Set(provider.segment),blocked=new Set(provider.suppressed);
 for(const [e,[,unsub]] of contacts)if(unsub)blocked.add(e);
 const held=e=>(accounts.has(e)&&!opted.has(e))||declined.has(e);
 const candidates=[...meetup].filter(e=>!held(e)&&!blocked.has(e));
 const desired=new Set([...candidates,...opted].filter(e=>!declined.has(e)&&!blocked.has(e)));
 const n=(s,f)=>[...s].filter(f).length;
 return {mode:'read_only_candidate_preview',project:PROJECT,segment_id:SEGMENT,meetup_members:698,meetup_addresses:meetup.size,without_email:319,website_opt_ins:opted.size,overlap_with_website_opt_ins:n(meetup,e=>opted.has(e)),meetup_held_by_website:n(meetup,held),meetup_held_by_provider:n(meetup,e=>blocked.has(e)),meetup_candidate_count:candidates.length,potential_combined_recipients:desired.size,current_segment_contacts:segment.size,candidate_create:n(desired,e=>!contacts.has(e)),candidate_add_existing:n(desired,e=>contacts.has(e)&&!segment.has(e)),candidate_keep:n(desired,e=>segment.has(e)),candidate_remove:n(segment,e=>!desired.has(e)),database_writes:0,resend_writes:0,emails_sent:0,activation_ready:false};
}
export async function preview(deps,token,body,expected=ROSTER_SHA){
 if(!await authorized(deps.read,token))return {status:403,body:{ok:false,code:'admin_required'}};
 let stage='roster';
 try{
  const roster=await checkedRoster(await body(),expected);
  stage='database_snapshot';const db=await databaseSnapshot(deps.read,deps.consent);
  stage='provider_snapshot';const provider=await providerSnapshot(deps.get);
  stage='provider_recheck';require(JSON.stringify(provider)===JSON.stringify(await providerSnapshot(deps.get)));
  stage='database_recheck';require(JSON.stringify(db)===JSON.stringify(await databaseSnapshot(deps.read,deps.consent)));
  stage='authorization_recheck';require(await authorized(deps.read,token));
  return {status:200,body:{ok:true,...plan(roster,db,provider)}};
 }catch{return {status:503,body:{ok:false,code:stage+'_failed'}};}
}
