import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizeSync, synchronizeFirst, PROJECT, SEGMENT, NAME} from '../supabase/functions/newsletter-sync/sync.mjs';
const token='a'.repeat(64);
test('method, token, mode and write-state boundaries',()=>{
 const g=(method='POST',provided=token,mode='preview',state='disabled',expected=token)=>authorizeSync(method,provided,expected,mode,state);
 assert.equal(g('GET').code,'post_required');
 assert.equal(g('POST','').code,'forbidden');
 assert.equal(g('POST','b'.repeat(64)).code,'forbidden');
 assert.equal(g('POST',token,'preview','disabled','').code,'forbidden');
 assert.equal(g('POST',token,'invalid').code,'invalid_mode');
 assert.equal(g(),null);
 for(const state of ['disabled','first-only','enabled','']){
  const probe=g('POST',token,'preflight',state);
  assert.equal(probe.status,state==='disabled'?403:409);
  assert.equal(g('POST',token,'apply',state)?.code,state==='enabled'?undefined:'apply_disabled');
  assert.equal(g('POST',token,'first',state)?.code,state==='first-only'?undefined:'first_disabled');
 }
});
const email='first@example.test', id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
function fixture({emails=[email],existing=false,suppressed=false,changeAfterCreate=false,changeAfterAdd=false}={}){
 let global=existing?[{id,email,unsubscribed:false}]:[],segment=[];
 let allowed=[...emails],writes=[];
 const list=data=>({object:'list',has_more:false,data});
 const consent=async()=>({project:PROJECT,emails:allowed});
 const api=async(method,path,body)=>{
  const route=path.split('?')[0];
  if(method==='GET'){
   if(route==='/segments/'+SEGMENT)return {id:SEGMENT,name:NAME};
   if(route==='/contacts')return list(global);
   if(route==='/segments/'+SEGMENT+'/contacts')return list(segment);
   if(route==='/suppressions')return list(suppressed?[{id,email}]:[]);
  }
  writes.push([method,route,body]);
  if(method==='POST'&&route==='/contacts'){
   assert.deepEqual(body,{email});global=[{id,email,unsubscribed:false}];
   if(changeAfterCreate)allowed=[];return {};
  }
  if(method==='POST'&&route==='/contacts/'+id+'/segments/'+SEGMENT){
   segment=[...global];if(changeAfterAdd)allowed=[];return {};
  }
  throw Error('unexpected upstream operation');
 };
 return {api,consent,writes};
}
test('sole absent contact creates and adds once',async()=>{
 const {api,consent,writes}=fixture();
 assert.deepEqual(await synchronizeFirst(api,consent),{mode:'first',counts:{create:0,add:0,remove:0,keep:1,suppressed:0},changed:{created:1,added:1,removed:0}});
 assert.equal(writes.length,2);
});
for(const [name,options] of Object.entries({noConsent:{emails:[]},multiple:{emails:[email,'second@example.test']},existing:{existing:true},suppressed:{suppressed:true}})){
 test('reject changed initial plan: '+name,async()=>{
  const {api,consent,writes}=fixture(options);
  await assert.rejects(synchronizeFirst(api,consent));assert.equal(writes.length,0);
 });
}
test('consent changes after create: stop before segment add',async()=>{
 const {api,consent,writes}=fixture({changeAfterCreate:true});
 await assert.rejects(synchronizeFirst(api,consent));assert.equal(writes.length,1);
});
test('consent changes after add: fail final proof, no retry or removal',async()=>{
 const {api,consent,writes}=fixture({changeAfterAdd:true});
 await assert.rejects(synchronizeFirst(api,consent));assert.equal(writes.length,2);
});
test('deadline elapsed: no writes',async()=>{
 const {api,consent,writes}=fixture();
 await assert.rejects(synchronizeFirst(api,consent,Date.now()-1));assert.equal(writes.length,0);
});
