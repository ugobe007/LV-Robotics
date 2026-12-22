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
test("no duplicate message id, no default GET or public photo upload",()=>{
  const m=read("membership.html"); assert.equal((m.match(/id="formMessage"/g)||[]).length,1); assert.match(m,/method="post" hidden/); assert.match(m,/<fieldset disabled>/); assert.match(m,/Online signup is temporarily unavailable/); assert.match(m,/<button type="submit"[^>]*disabled/); assert.doesNotMatch(source,/getPublicUrl|\.select\(/);
});
test("Member Center links and review boundary",()=>{
  const m=read("members.html"); for(const link of ["community.html","events.html","research/","news/","membership.html","https://www.ces.tech/reginfo","mailto:info@lvrobotics.org?subject="]) assert.ok(m.includes(link),link);
  assert.match(m,/review requests individually/); assert.match(m,/nothing is sent automatically/); assert.doesNotMatch(m,/<form|<script|\.pdf/);
  for(const f of ["index.html","community.html","membership.html"]) assert.match(read(f),/href="members.html"/);
  assert.match(read("Dockerfile"),/COPY members.html/);
});
