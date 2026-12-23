import test from 'node:test';
import assert from 'node:assert/strict';
import {PROJECT,SEGMENT,NAME,synchronize,pages} from '../supabase/functions/newsletter-sync/sync.mjs';
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
function fixture(){
 let contacts=[{id:id(1),email:'blocked@example.invalid',unsubscribed:true},{id:id(2),email:'withdrawn@example.invalid',unsubscribed:false},{id:id(3),email:'bounced@example.invalid',unsubscribed:false}];
 let membership=new Set([id(1),id(2),id(3)]), allowed=['new@example.invalid','blocked@example.invalid','bounced@example.invalid'];
 let writes=[];
 let consent=async()=>({project:PROJECT,emails:allowed});
 let api=async(method,path,body)=>{
  const list=data=>({object:'list',has_more:false,data});
  if(method==='GET'){
   if(path==='/segments/'+SEGMENT)return {id:SEGMENT,name:NAME};
   if(path.startsWith('/contacts?'))return list(contacts);
   if(path.startsWith('/segments/'+SEGMENT+'/contacts?'))return list(contacts.filter(c=>membership.has(c.id)));
   if(path.startsWith('/suppressions?'))return list([{id:id(9),email:'bounced@example.invalid'}]);
  }
  writes.push([method,path,body]);
  if(method==='POST'&&path==='/contacts'){assert.deepEqual(body,{email:'new@example.invalid'});contacts.push({id:id(4),email:body.email,unsubscribed:false});return {};}
  const m=path.match(/^\/contacts\/([^/]+)\/segments\/(.+)$/);assert.equal(m[2],SEGMENT);
  if(method==='DELETE')membership.delete(m[1]);else if(method==='POST')membership.add(m[1]);else assert.fail();
  return {};
 };
 return {api,consent,writes,membership,setAllowed:x=>allowed=x};
}
test('preview is read-only; suppressions and withdrawals excluded',async()=>{let f=fixture();let r=await synchronize(f.api,f.consent);assert.deepEqual(r.counts,{create:1,add:0,remove:3,keep:0,suppressed:2});assert.equal(f.writes.length,0);});
test('apply removes first, creates only eligible, rerun idempotent',async()=>{let f=fixture();let r=await synchronize(f.api,f.consent,true);assert.deepEqual(r.counts,{create:0,add:0,remove:0,keep:1,suppressed:2});assert.deepEqual([...f.membership],[id(4)]);assert.equal(f.writes[0][0],'DELETE');let n=f.writes.length;await synchronize(f.api,f.consent,true);assert.equal(f.writes.length,n);});
test('wrong project or segment fail closed',async()=>{let f=fixture();await assert.rejects(synchronize(f.api,async()=>({project:'wrong',emails:[]}),true));await assert.rejects(synchronize(async()=>({id:SEGMENT,name:'wrong'}),f.consent,true));assert.equal(f.writes.length,0);});
test('incomplete or repeated pagination fails closed',async()=>{await assert.rejects(pages(async()=>({object:'list',has_more:true,data:[]} ),'/contacts'));await assert.rejects(pages(async()=>({object:'list',has_more:true,data:[{id:id(1)}]}),'/contacts'));});
test('provider suppression outage cannot write',async()=>{let f=fixture();await assert.rejects(synchronize((m,p,b)=>p.startsWith('/suppressions?')?Promise.reject(new Error()):f.api(m,p,b),f.consent,true));assert.equal(f.writes.length,0);});
