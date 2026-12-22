const {test}=require("node:test"), assert=require("node:assert/strict");
const {newsletterPreference,saveNewsletter}=require("../js/member-account.js");
function fixture({verified=true, row=null}={}){
  const user={id:"u1",email:"owner@example.invalid",email_confirmed_at:verified?"2026-12-22":null};
  let writes=0;
  const client={auth:{getUser:async()=>({data:{user}})},from(name){
    assert.equal(name,"newsletter_preferences");
    return {select(){return {eq(k,v){assert.equal(v,user.id);return {maybeSingle:async()=>({data:row})}}}},
      insert(value){writes++;assert.equal(value.user_id,user.id);row={...value,email_at_consent:user.email};return {error:null}},
      update(value){return {eq(k,v){assert.equal(v,user.id);writes++;row={...row,...value};return {error:null}}}}};
  }};
  return {client,writes:()=>writes};
}
test("newsletter opt-in and withdrawal are independent of membership",async()=>{
  const f=fixture();
  assert.equal((await newsletterPreference(f.client)).subscribed,false);
  assert.equal((await saveNewsletter(f.client,true,"u1")).subscribed,true);
  assert.equal((await saveNewsletter(f.client,false,"u1")).subscribed,false);
  assert.equal(f.writes(),2);
});
test("unverified identity, stale identity and malformed rows fail closed",async()=>{
  for(const f of [fixture({verified:false}),fixture({row:{user_id:"u2",subscribed:true,email_at_consent:"owner@example.invalid"}})]){
    await assert.rejects(saveNewsletter(f.client,true,"u1"));assert.equal(f.writes(),0);
  }
  const f=fixture();await assert.rejects(saveNewsletter(f.client,true,"other"));assert.equal(f.writes(),0);
});
