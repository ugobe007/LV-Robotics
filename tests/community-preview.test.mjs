import test from 'node:test';
import assert from 'node:assert/strict';
import {preview,digest,databaseSnapshot,providerSnapshot,ROSTER_SHA} from '../supabase/functions/newsletter-sync/community-preview.mjs';
import {PROJECT,SEGMENT,NAME} from '../supabase/functions/newsletter-sync/sync.mjs';
import browser from '../js/community-bridge-admin.js';
const ids=['11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333'];
const emails=Array.from({length:379},(_,i)=>'member'+String(i).padStart(3,'0')+'@example.invalid');
const token='Bearer '+ 'a'.repeat(30);
const header=(k,v)=>new Headers({[k]:v});
function fixture(role='super_admin'){
 let reads=0,provider=0,body=0;
 const user={id:ids[0],role:'authenticated',is_anonymous:false,email_confirmed_at:'2026-01-01'};
 const rows=[{id:ids[0],email:emails[0]},{id:ids[1],email:emails[1]}];
 const deps={
  read:async(path,auth)=>{reads++;if(path==='/auth/v1/user'){assert.equal(auth,token);return {body:user};}
   if(path.startsWith('/rest/v1/admin_users?')){assert.equal(auth,token);return {body:[{role}]};}
   assert.equal(auth,undefined);
   if(path.startsWith('/auth/v1/admin/users?'))return {body:{users:rows},headers:header('x-total-count','2')};
   if(path.startsWith('/rest/v1/newsletter_preferences?'))return {body:[{user_id:ids[0],subscribed:true,email_at_consent:emails[0]},{user_id:ids[1],subscribed:false,email_at_consent:emails[1]}],headers:header('content-range','0-1/2')};
   throw Error('unexpected path');},
  consent:async()=>({project:PROJECT,emails:[emails[0]]}),
  get:async(path)=>{provider++;const c={id:ids[2],email:emails[0],unsubscribed:false};
   if(path==='/segments/'+SEGMENT)return {id:SEGMENT,name:NAME};
   if(path.startsWith('/contacts?')||path.startsWith('/segments/'+SEGMENT+'/contacts?'))return {object:'list',data:[c],has_more:false};
   if(path.startsWith('/suppressions?'))return {object:'list',data:[{id:ids[1],email:emails[2]}],has_more:false};
   throw Error('unexpected path');}
 };
 return {deps,counts:()=>({reads,provider,body}),body:async()=>{body++;return {emails};}};
}
test('admin only; denied user never reads roster or provider',async()=>{
 const f=fixture('moderator');const r=await preview(f.deps,token,f.body);assert.equal(r.status,403);assert.deepEqual(f.counts(),{reads:2,provider:0,body:0});
});
test('approved fixture, double snapshot, opt-out and suppression win',async()=>{
 const f=fixture();const r=await preview(f.deps,token,f.body,await digest(emails.join('\n')));
 assert.equal(r.status,200);assert.equal(r.body.potential_combined_recipients,377);assert.equal(r.body.candidate_keep,1);assert.equal(r.body.candidate_create,376);assert.equal(r.body.database_writes,0);assert.equal(r.body.activation_ready,false);assert(!JSON.stringify(r.body).includes('@'));
 assert.equal(f.counts().provider,8);
});
test('unapproved roster stops before privileged read',async()=>{
 const f=fixture();const r=await preview(f.deps,token,f.body,ROSTER_SHA);assert.equal(r.body.code,'roster_failed');assert.equal(f.counts().provider,0);assert.equal(f.counts().reads,2);
});
test('missing DB total fails closed',async()=>{const f=fixture();await assert.rejects(databaseSnapshot(async()=>({body:{users:[]},headers:new Headers()}),f.deps.consent));});
test('provider drift or inconsistent snapshot fails',async()=>{const f=fixture();await assert.rejects(providerSnapshot(async path=>path==='/segments/'+SEGMENT?{id:SEGMENT,name:'wrong'}:f.deps.get(path)));});
test('CSV parser handles escaped commas and newlines; denies malformed',()=>{
 assert.deepEqual(browser.parse('a,b\r\n"x,y","z""q"\r\n"a\nb",c\r\n'),[['a','b'],['x,y','z"q'],['a\nb','c']]);
 assert.throws(()=>browser.parse('a,"unterminated'));assert.throws(()=>browser.parse('a,"b"c'));
});
