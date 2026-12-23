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
