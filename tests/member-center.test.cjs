const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("js/membership.js","utf8");
const read = p => fs.readFileSync(p,"utf8");

function harness(available) {
  const events={}, button={disabled:false}, calls=[];
  const form={querySelector:()=>button,addEventListener:(n,fn)=>events[n]=fn};
  const window={supabase:available?{createClient:()=>{calls.push("client");throw Error("must not initialize");}}:undefined};
  vm.runInNewContext(source,{window,document:{addEventListener:(n,fn)=>events[n]=fn,getElementById:()=>form}});
  events.DOMContentLoaded();
  return {button,calls,submit:()=>{let prevented=false;events.submit({preventDefault(){prevented=true;}});return prevented;}};
}
for(const available of [true,false]){
  test("signup remains paused with SDK "+(available?"present":"absent"),()=>{
    const h=harness(available); assert.equal(h.button.disabled,true); assert.equal(h.submit(),true); assert.deepEqual(h.calls,[]);
  });
}
test("password sign-in never creates a new account",async()=>{
  const main=read("js/main.js"), start=main.indexOf("async function signInWithPassword()"), end=main.indexOf("window.signInWithPassword = signInWithPassword;",start);
  assert.ok(start>=0&&end>start);
  const fn=main.slice(start,end), calls=[], alerts=[];
  const button={disabled:false,textContent:"Continue"};
  for(const error of [{message:"Invalid login credentials"},{message:"Email not confirmed"},{message:"Other error"}]){
    calls.length=0;alerts.length=0;
    const ctx=vm.createContext({sbClient:{auth:{signInWithPassword:async()=>{calls.push("signIn");return {error};},signUp:async()=>{calls.push("signUp");throw Error("must not create");}}},document:{getElementById:id=>({value:id==="modalAuthEmail"?"fixture@example.invalid":"fixture-password",focus(){}}),querySelector:()=>button},alert:s=>alerts.push(s),debugError(){},debugLog(){},setTimeout(){},closeSignInModal(){}});
    await vm.runInContext(fn+"\n signInWithPassword()",ctx);
    assert.deepEqual(calls,["signIn"]);assert.equal(button.disabled,false);assert.ok(alerts.length);
  }
});
test("existing password sign-in still works",async()=>{
  const main=read("js/main.js"), start=main.indexOf("async function signInWithPassword()"), end=main.indexOf("window.signInWithPassword = signInWithPassword;",start);
  const calls=[], alerts=[], button={disabled:false,textContent:"Continue"};
  const ctx=vm.createContext({sbClient:{auth:{signInWithPassword:async()=>{calls.push("signIn");return {data:{session:{user:{}}},error:null};},signUp:async()=>{calls.push("signUp");}}},document:{getElementById:id=>({value:id==="modalAuthEmail"?"fixture@example.invalid":"fixture-password",focus(){}}),querySelector:()=>button},alert:s=>alerts.push(s),debugError(){},debugLog(){},setTimeout(){},closeSignInModal(){calls.push("close");}});
  await vm.runInContext(main.slice(start,end)+"\n signInWithPassword()",ctx);
  assert.deepEqual(calls,["signIn","close"]);assert.match(alerts[0],/Welcome back/);
});
test("join path is honest, no disabled legacy form or personal collection",()=>{
  const m=read("membership.html");
  assert.match(m,/Online signup is temporarily unavailable/);
  assert.match(m,/Prepare membership request/);
  assert.match(m,/https:\/\/www.meetup.com\/las-vegas-robotics-meetup\//);
  assert.doesNotMatch(m,/<form|<script|type="password"|type="tel"/);
});
test("Member Center links and review boundary",()=>{
  const m=read("members.html"); for(const link of ["community.html","events.html","research/","news/","membership.html","https://www.ces.tech/reginfo","mailto:info@lvrobotics.org?subject="]) assert.ok(m.includes(link),link);
  assert.match(m,/review requests individually/); assert.match(m,/nothing is sent automatically/);
  assert.match(m,/<form id="mc-sign-in" method="post" hidden><fieldset disabled>/);
  assert.doesNotMatch(m,/\.pdf/);
  for(const f of ["index.html","community.html","membership.html"]) assert.match(read(f),/href="members.html(?:#account)?"/);
  assert.match(read("Dockerfile"),/COPY members.html/);
});
const {inspectAccount,passwordSignIn}=require("../js/member-account.js");
const confirmed={id:"u1",email:"fixture@example.invalid",email_confirmed_at:"2026-01-01",is_anonymous:false};
function account({session=true,user=confirmed,authError=null,rows=[],profileError=null,signInError=null}={}){
  const calls=[];
  return {calls,client:{
    auth:{
      getSession:async()=>{calls.push("session");return {data:{session:session?{}:null}};},
      getUser:async()=>{calls.push("verified_user");return {data:{user},error:authError};},
      signInWithPassword:async({email,password})=>{calls.push(["signin",email,password]);return {data:{session:{}},error:signInError};},
      signUp:async()=>{throw Error("signup forbidden");}
    },
    from:table=>{calls.push(table);return {select:fields=>{calls.push(fields);return {eq:(field,id)=>{calls.push([field,id]);return {limit:async n=>{calls.push(n);return {data:rows,error:profileError};}};}};}};}
  }};
}
test("no session means no private database read",async()=>{
  const x=account({session:false});assert.deepEqual(await inspectAccount(x.client),{state:"signed_out"});assert.deepEqual(x.calls,["session"]);
});
test("confirmed network identity required before member lookup",async()=>{
  for(const opts of [{user:null},{user:{...confirmed,email_confirmed_at:null}},{user:{...confirmed,is_anonymous:true}},{authError:{message:"expired"}}]){
    const x=account(opts);assert.equal((await inspectAccount(x.client)).state,"unverified");assert.deepEqual(x.calls,["session","verified_user"]);
  }
});
test("profile check selects only owner ID; never marks affiliation verified",async()=>{
  const x=account({rows:[{user_id:"u1"}]});
  assert.deepEqual(await inspectAccount(x.client),{state:"profile_present",email:confirmed.email});
  assert.deepEqual(x.calls,["session","verified_user","members","user_id",["user_id","u1"],2]);
  assert.equal((await inspectAccount(account().client)).state,"profile_missing");
});
test("cross-account, duplicate and failed profile reads fail closed",async()=>{
  for(const opts of [{rows:[{user_id:"u2"}]},{rows:[{user_id:"u1"},{user_id:"u1"}]},{profileError:{message:"denied"}}]){
    assert.equal((await inspectAccount(account(opts).client)).state,"profile_unavailable");
  }
});
test("password sign-in cannot create accounts",async()=>{
  const x=account({signInError:{message:"denied"}});await assert.rejects(passwordSignIn(x.client,"fixture@example.invalid","fixture-password"));assert.equal(x.calls.length,1);
  const y=account();assert.equal((await passwordSignIn(y.client,"  fixture@example.invalid  ","fixture-password")).state,"profile_missing");assert.equal(y.calls[0][1],"fixture@example.invalid");
});
test("member account uses same public project key as main, only read-only profile API",()=>{
  const script=read("js/member-account.js"),main=read("js/main.js");
  const key=main.match(/const SUPABASE_ANON_KEY = '([^']+)'/)[1];
  assert.ok(script.includes(key));
  assert.match(script,/ubanpswucfkdvixityoe/);
  assert.doesNotMatch(script,/\.signUp\(|\.insert\(|\.update\(|\.delete\(|service_role/);
  assert.match(script,/detail.textContent/);
});
