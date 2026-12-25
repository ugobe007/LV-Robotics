const {test}=require("node:test");
const assert=require("node:assert/strict");
const {requestPasswordReset,completePasswordReset}=require("../js/member-account.js");
const user={id:"a",email:"example@example.com",email_confirmed_at:"2026-01-01"};
const session={user,access_token:"test-session"};
const password="synthetic-only-password";
const recovery={userId:"a",token:"test-session"};
test("reset request fixes canonical redirect and never reveals provider rejection",async()=>{
 let args;
 const client={auth:{getSession:async()=>({data:{session:null}}),resetPasswordForEmail:async(...a)=>{args=a;return {error:new Error("unknown")}}}};
 await requestPasswordReset(client," example@example.com ");
 assert.deepEqual(args,["example@example.com",{redirectTo:"https://www.lvrobotics.org/members.html"}]);
 client.auth.getSession=async()=>({data:{session}});
 await assert.rejects(requestPasswordReset(client,"example@example.com"),/sign_out_required/);
});
test("password change needs recovery context, matching identity and matching passwords",async()=>{
 let writes=0;
 const client={auth:{getUser:async()=>({data:{user}}),getSession:async()=>({data:{session}}),updateUser:async value=>{writes++;assert.deepEqual(value,{password});return {data:{user}}}}};
 for(const [state,p,c,active] of [[null,password,password,true],[recovery,password,"different",true],[{...recovery,token:"other"},password,password,true],[{...recovery,userId:"other"},password,password,true],[recovery,password,password,false],[recovery,"short","short",true]])
  await assert.rejects(completePasswordReset(client,state,p,c,()=>active));
 assert.equal(writes,0);
 await completePasswordReset(client,recovery,password,password);
 assert.equal(writes,1);
});
test("unverified account cannot change password",async()=>{
 const client={auth:{getUser:async()=>({data:{user:{...user,email_confirmed_at:null}}}),updateUser:async()=>assert.fail("unexpected password write")}};
 await assert.rejects(completePasswordReset(client,recovery,password,password),/identity_unverified/);
});
