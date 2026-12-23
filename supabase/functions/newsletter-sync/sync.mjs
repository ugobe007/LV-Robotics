export const PROJECT = 'ubanpswucfkdvixityoe';
export const SEGMENT = 'defb6ebf-adc3-4b02-92f7-342e6ea17ff7';
export const NAME = 'LV Robotics Newsletter';
const assert = (ok) => { if (!ok) throw new Error('invalid or incomplete sync data'); };
const email = (v) => { assert(typeof v==='string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length<=320); return v.toLowerCase(); };
const id = (v) => { assert(typeof v==='string' && /^[0-9a-f-]{36}$/i.test(v)); return v; };
const set = (rows) => { const s=new Set(rows.map(email)); assert(s.size===rows.length); return s; };
export async function pages(api, path) {
  const rows=[], seen=new Set(); let after='';
  for(let i=0;i<100;i++){
    const r=await api('GET',path+'?limit=100'+(after?'&after='+encodeURIComponent(after):''));
    assert(r?.object==='list' && Array.isArray(r.data) && typeof r.has_more==='boolean');
    for(const x of r.data){const k=id(x.id);assert(!seen.has(k));seen.add(k);rows.push(x);}
    if(!r.has_more)return rows;
    assert(r.data.length>0);after=r.data.at(-1).id;
  }
  throw new Error('pagination cap');
}
export async function snapshot(api, consent) {
  const s=await api('GET','/segments/'+SEGMENT);
  assert(s?.id===SEGMENT && s.name===NAME);
  const raw=await consent();assert(raw?.project===PROJECT && Array.isArray(raw.emails));
  const allowed=set(raw.emails);
  const global=new Map(), segment=new Map();
  for(const c of await pages(api,'/contacts')){
    const e=email(c.email);assert(!global.has(e)&&typeof c.unsubscribed==='boolean');global.set(e,{id:id(c.id),unsubscribed:c.unsubscribed});
  }
  for(const c of await pages(api,'/segments/'+SEGMENT+'/contacts')){
    const e=email(c.email);assert(!segment.has(e)&&global.get(e)?.id===id(c.id)&&global.get(e)?.unsubscribed===c.unsubscribed);segment.set(e,c.id);
  }
  const suppressed=set((await pages(api,'/suppressions')).map(c=>c.email));
  const eligible=e=>allowed.has(e)&&!suppressed.has(e)&&!global.get(e)?.unsubscribed;
  const plan={create:[],add:[],remove:[],keep:[],suppressed:[]};
  for(const e of allowed){
    if(!eligible(e))plan.suppressed.push(e);
    else if(!global.has(e))plan.create.push(e);
    else if(!segment.has(e))plan.add.push(e);
    else plan.keep.push(e);
  }
  for(const e of segment.keys())if(!eligible(e))plan.remove.push(e);
  return {plan,global,segment};
}
const counts=p=>Object.fromEntries(Object.entries(p).map(([k,v])=>[k,v.length]));
// One bounded, serialized reconciliation; only fixed segment changes, never global status updates or sends.
export async function synchronize(api, consent, apply=false, deadline=Date.now()+90000) {
  const initial=await snapshot(api,consent);
  if(!apply)return {mode:'preview',counts:counts(initial.plan)};
  const changed={created:0,added:0,removed:0};
  for(let i=0;i<10;i++){
    assert(Date.now()<deadline);
    const {plan,global,segment}=await snapshot(api,consent);
    if(plan.remove.length){await api('DELETE','/contacts/'+segment.get(plan.remove[0])+'/segments/'+SEGMENT);changed.removed++;continue;}
    const e=plan.create[0]??plan.add[0];if(!e)return {mode:'apply',counts:counts(plan),changed};
    const current=await consent();assert(current?.project===PROJECT&&Array.isArray(current.emails));
    if(!set(current.emails).has(e))continue;
    // Omit the global unsubscribe flag, and do not create with segment membership.
    // Re-read provider state in the next iteration before adding.
    if(plan.create.length){await api('POST','/contacts',{email:e});changed.created++;}
    else {await api('POST','/contacts/'+global.get(e).id+'/segments/'+SEGMENT);changed.added++;}
  }
  const final=await snapshot(api,consent);
  return {mode:'apply',counts:counts(final.plan),changed};
}


// Pure guard shared by the live endpoint and offline tests. Preflight never
 // enters the upstream path, even if the owner accidentally enables writes.
export function authorizeSync(method,provided,expected,mode,state) {
  const deny=(status,code)=>({status,code});
  if(method!=='POST')return deny(405,'post_required');
  if(!/^[a-f0-9]{64}$/.test(expected)||provided.length!==expected.length)return deny(403,'forbidden');
  let diff=0;for(let i=0;i<expected.length;i++)diff|=provided.charCodeAt(i)^expected.charCodeAt(i);
  if(diff!==0)return deny(403,'forbidden');
  if(!['preview','apply','first','preflight'].includes(mode))return deny(400,'invalid_mode');
  if(mode==='preflight')return state==='disabled'?deny(403,'apply_disabled'):deny(409,'writes_not_disabled');
  if(mode==='apply'&&state!=='enabled')return deny(403,'apply_disabled');
  if(mode==='first'&&state!=='first-only')return deny(403,'first_disabled');
  return null;
}

// One consented address, exactly two bounded writes (create then segment add).
// If the reviewed plan has changed or any step is partial, stop; no retries.
export async function synchronizeFirst(api,consent,deadline=Date.now()+90000) {
  const only=(p,kind,e)=>Object.entries(p).every(([k,v])=>k===kind?v.length===1&&v[0]===e:v.length===0);
  const checkConsent=async e=>{const raw=await consent();assert(raw?.project===PROJECT&&Array.isArray(raw.emails));const a=set(raw.emails);assert(a.size===1&&a.has(e)&&Date.now()<deadline);};
  const initial=await snapshot(api,consent);
  const e=initial.plan.create[0];assert(e&&only(initial.plan,'create',e));
  await checkConsent(e);
  await api('POST','/contacts',{email:e});
  const after=await snapshot(api,consent);
  assert(only(after.plan,'add',e));
  await checkConsent(e);
  await api('POST','/contacts/'+after.global.get(e).id+'/segments/'+SEGMENT);
  const final=await snapshot(api,consent);
  assert(only(final.plan,'keep',e));
  return {mode:'first',counts:counts(final.plan),changed:{created:1,added:1,removed:0}};
}
