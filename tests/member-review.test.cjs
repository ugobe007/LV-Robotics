const {test}=require("node:test");
const assert=require("node:assert/strict");
const {listApplicationsPage}=require("../js/member-account.js");
const fs=require("node:fs");
const user={id:"admin",email:"admin@example.invalid",email_confirmed_at:"2026-01-01"};
function fixture({role="super_admin",rows=[],decisions=[],error=null}={}){
 const calls=[];
 const client={auth:{getUser:async()=>({data:{user}})},from(table){
  calls.push(table);const q={select:()=>q,eq:()=>q,order:()=>q,in:(key,ids)=>{calls.push(ids);return q},limit:async()=>({data:table==="admin_users"?[{role}]:decisions}),range:async(a,b)=>{calls.push([a,b]);return {data:rows,error}}};return q;
 }};
 return {client,calls};
}
const rows=Array.from({length:51},(_,i)=>({user_id:"u"+i,first_name:"Fixture",last_name:"Member",email:"fixture@example.invalid"}));
test("pagination returns 50 website profiles with real approval source",async()=>{
 const f=fixture({rows,decisions:[{user_id:"u0",decision:"approved",decision_source:"automatic"}]});
 const page=await listApplicationsPage(f.client,50);
 assert.equal(page.rows.length,50);assert.equal(page.hasNext,true);
 assert.deepEqual(f.calls[2],[50,100]);assert.equal(page.rows[0].source,"automatic");assert.equal(page.rows[1].decision,"pending");
});
test("non-admin cannot read membership directory",async()=>{
 const f=fixture({role:"moderator",rows});
 await assert.rejects(listApplicationsPage(f.client));assert.deepEqual(f.calls,["admin_users"]);
});
test("invalid decision data and invalid pages fail closed",async()=>{
 for(const decisions of [[{user_id:"other",decision:"approved",decision_source:"automatic"}],[{user_id:"u0",decision:"fake",decision_source:"automatic"}]]){
  const f=fixture({rows,decisions});await assert.rejects(listApplicationsPage(f.client));
 }
 const f=fixture({rows});await assert.rejects(listApplicationsPage(f.client,1));assert.equal(f.calls.length,0);
});
test("admin review uses ledger and member center displays subscribed state",()=>{
 const admin=fs.readFileSync("admin.html","utf8"), member=fs.readFileSync("members.html","utf8"), script=fs.readFileSync("js/member-account.js","utf8");
 assert.match(admin,/data-section="users"[^>]*>[^\n]*Membership Review/);
 assert.match(admin,/window\.LVMemberReview\.listApplicationsPage/);
 assert.doesNotMatch(admin,/onclick="removeMember|id="addUserBtn"/);
 assert.match(member,/id="mc-admin-link"[^>]*href="admin\.html"[^>]*hidden/);
 assert.match(script,/subscribeButton\.textContent=pref\.subscribed\?"Subscribed"/);
});
