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
test("join path offers self enrollment without collecting personal data",()=>{
  const m=read("membership.html");
  assert.match(m,/No invitation code or payment information required/);
  assert.match(m,/<a class="mc-primary" href="members\.html#account">Join LV Robotics<\/a>/);
  assert.match(m,/<a class="mc-primary" href="members\.html#account">Create your account<\/a>/);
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
const {inspectAccount,passwordSignIn,submitEnrollment,reviewApplication,listApplications,registerAccount,enrollmentReady,updateOwnProfile}=require("../js/member-account.js");
const confirmed={id:"u1",email:"fixture@example.invalid",email_confirmed_at:"2026-01-01",is_anonymous:false};
function account({session=true,user=confirmed,authError=null,rows=[],profileError=null,signInError=null,approvals=[],approvalError=null,admin=[],writeError=null,ready=true,signupError=null,signupSession=null}={}){
  const calls=[];
  return {calls,client:{
    rpc:async name=>{calls.push(["rpc",name]);return {data:ready};},
    auth:{
      getSession:async()=>{calls.push("session");return {data:{session:session?{}:null}};},
      getUser:async()=>{calls.push("verified_user");return {data:{user},error:authError};},
      signInWithPassword:async({email,password})=>{calls.push(["signin",email,password]);return {data:{session:{}},error:signInError};},
      signUp:async args=>{calls.push(["signup",args]);return {data:{session:signupSession},error:signupError};},
      signOut:async()=>{calls.push("signout");return {};}
    },
    from:table=>{
      calls.push(table);
      const response=()=>({data:table==="members"?rows:table==="member_approvals"?approvals:admin,error:table==="members"?profileError:table==="member_approvals"?approvalError:null});
      return {
        select:fields=>{calls.push(fields);return {
          eq:(field,id)=>{calls.push([field,id]);return {limit:async n=>{calls.push(n);return response();}};},
          order:()=>({limit:async()=>response()}),
          in:()=>({limit:async()=>response()})
        };},
        insert:payload=>{calls.push(["insert",payload]);return {select:()=>({single:async()=>{
          if(!writeError){rows.push({user_id:payload.user_id});approvals.push({user_id:payload.user_id,decision:"approved"});}return {data:{user_id:payload.user_id},error:writeError};
        }})};},
        update:payload=>{calls.push(["update",payload]);return {eq:(field,id)=>{calls.push(["update_scope",field,id]);return {select:()=>({single:async()=>{if(!writeError)Object.assign(rows[0],payload);return {data:{user_id:id},error:writeError};}})};}};},
        upsert:(payload,options)=>{calls.push(["upsert",payload,options]);return {select:()=>({single:async()=>({data:{user_id:payload.user_id,decision:payload.decision},error:writeError})})};}
      };
    }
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
test("owner profile presence is pending, only separate decision approves",async()=>{
  const x=account({rows:[{user_id:"u1"}]});
  assert.deepEqual(await inspectAccount(x.client),{state:"pending",email:confirmed.email,isAdmin:false});
  assert.deepEqual(x.calls.slice(0,10),["session","verified_user","admin_users","role",["user_id","u1"],2,"members","user_id,first_name,last_name,created_at",["user_id","u1"],2]);
  assert.equal((await inspectAccount(account().client)).state,"profile_missing");
  for(const decision of ["approved","declined"])
    assert.equal((await inspectAccount(account({rows:[{user_id:"u1"}],approvals:[{user_id:"u1",decision}]}).client)).state,decision);
});
test("cross-account, duplicate and failed profile reads fail closed",async()=>{
  for(const opts of [{rows:[{user_id:"u2"}]},{rows:[{user_id:"u1"},{user_id:"u1"}]},{profileError:{message:"denied"}}]){
    assert.equal((await inspectAccount(account(opts).client)).state,"profile_unavailable");
  }
});
test("unavailable, orphaned or malformed approval ledger keeps enrollment closed",async()=>{
  for(const opts of [{approvalError:{message:"missing"}},{approvals:[{user_id:"u1",decision:"approved"}]},{approvals:[{user_id:"u2",decision:"approved"}]},{approvals:[{user_id:"u1",decision:"invalid"}]}]){
    const x=account(opts);assert.equal((await inspectAccount(x.client)).state,"enrollment_unavailable");
    await assert.rejects(submitEnrollment(x.client,"First","Last",true));assert.ok(!x.calls.some(c=>Array.isArray(c)&&c[0]==="insert"));
  }
});
test("application derives identity from server and writes only minimal profile",async()=>{
  const x=account();assert.equal((await submitEnrollment(x.client," First ","Last",true)).state,"approved");
  const write=x.calls.find(c=>Array.isArray(c)&&c[0]==="insert");
  assert.deepEqual(write[1],{user_id:"u1",first_name:"First",last_name:"Last",email:confirmed.email,privacy_consent:true,email_consent:false});
  await assert.rejects(submitEnrollment(x.client,"First","Last",true));
  assert.equal(x.calls.filter(c=>Array.isArray(c)&&c[0]==="insert").length,1);
});
test("missing consent and unconfirmed account cannot submit",async()=>{
  for(const [opts,consent] of [[{},false],[{user:{...confirmed,email_confirmed_at:null}},true]]){
    const x=account(opts);await assert.rejects(submitEnrollment(x.client,"First","Last",consent));assert.ok(!x.calls.some(c=>Array.isArray(c)&&c[0]==="insert"));
  }
});
test("review queue and decision are admin-only",async()=>{
  const x=account();await assert.rejects(listApplications(x.client));await assert.rejects(reviewApplication(x.client,"u2","approved"));
  assert.ok(!x.calls.some(c=>Array.isArray(c)&&c[0]==="upsert"));
  const y=account({admin:[{role:"super_admin"}],rows:[{user_id:"u2",first_name:"A",last_name:"B",email:"fixture2@example.invalid"}]});
  assert.equal((await listApplications(y.client))[0].decision,"pending");
  assert.equal((await reviewApplication(y.client,"u2","approved")).decision,"approved");
  assert.deepEqual(y.calls.find(c=>Array.isArray(c)&&c[0]==="upsert")[1],{user_id:"u2",decision:"approved",reviewer_id:"u1",decision_source:"administrator"});
});
test("password sign-in cannot create accounts",async()=>{
  const x=account({signInError:{message:"denied"}});await assert.rejects(passwordSignIn(x.client,"fixture@example.invalid","fixture-password"));assert.equal(x.calls.length,1);
  const y=account();assert.equal((await passwordSignIn(y.client,"  fixture@example.invalid  ","fixture-password")).state,"profile_missing");assert.equal(y.calls[0][1],"fixture@example.invalid");
});
test("public key consistent, explicit signup, decision separate, manual activation SQL locked",()=>{
  const script=read("js/member-account.js"),main=read("js/main.js"),sql=read("supabase/member-enrollment-activation.sql");
  const key=main.match(/const SUPABASE_ANON_KEY = '([^']+)'/)[1];
  assert.ok(script.includes(key));assert.doesNotMatch(script,/\.delete\(|service_role/);assert.match(script,/client.auth.signUp\(/);
  assert.match(script,/detail.textContent/);
  assert.match(sql,/ALTER TABLE public.member_approvals ENABLE ROW LEVEL SECURITY/);
  assert.match(sql,/REVOKE ALL ON TABLE public.member_approvals FROM PUBLIC, anon, authenticated/);
  assert.match(sql,/GRANT SELECT, INSERT, UPDATE ON TABLE public.member_approvals TO authenticated/);
  assert.match(sql,/AS RESTRICTIVE FOR INSERT TO authenticated/);
  assert.match(sql,/Super administrators create approvals/);
  assert.match(sql,/reviewer_id=\(select auth.uid\(\)\)/);
  assert.doesNotMatch(sql,/SECURITY DEFINER/);
  assert.match(read("members.html"),/<form id="mc-enrollment" method="post" hidden><fieldset disabled>/);
});


test("signup is explicit, gated, requires a strong password and canonical confirmation redirect",async()=>{
  const x=account({ready:false});
  assert.equal(await enrollmentReady(x.client),false);
  await assert.rejects(registerAccount(x.client,"fixture@example.invalid","fixture-password"));
  await assert.rejects(submitEnrollment(x.client,"First","Last",true));
  assert.ok(!x.calls.some(c=>Array.isArray(c)&&["signup","insert"].includes(c[0])));
  const y=account();
  await assert.rejects(registerAccount(y.client,"fixture@example.invalid","short"));
  assert.equal(await registerAccount(y.client," fixture@example.invalid ","fixture-password"),true);
  assert.deepEqual(y.calls.find(c=>Array.isArray(c)&&c[0]==="signup")[1],{email:"fixture@example.invalid",password:"fixture-password",options:{emailRedirectTo:"https://www.lvrobotics.org/members.html"}});
  assert.ok(!y.calls.some(c=>Array.isArray(c)&&c[0]==="insert"));
});
test("unexpected auto-confirmation session is signed out and registration fails closed",async()=>{
  const x=account({signupSession:{}});
  await assert.rejects(registerAccount(x.client,"fixture@example.invalid","fixture-password"));
  assert.ok(x.calls.includes("signout"));
  const y=account({signupError:{message:"denied"}});
  await assert.rejects(registerAccount(y.client,"fixture@example.invalid","fixture-password"));
});
test("automatic approval is private, atomically generated by database trigger, not a client upsert",()=>{
  const sql=read("supabase/open-enrollment-activation.sql");
  assert.match(sql,/CREATE SCHEMA lv_membership_private/);
  assert.match(sql,/SECURITY DEFINER SET search_path=''/);
  assert.match(sql,/REVOKE ALL ON FUNCTION lv_membership_private.auto_enroll\(\) FROM PUBLIC, anon, authenticated/);
  assert.match(sql,/auth.uid\(\) IS DISTINCT FROM NEW.user_id/);
  assert.match(sql,/u.email_confirmed_at IS NOT NULL/);
  assert.match(sql,/VALUES\(NEW.user_id,'approved','automatic',NULL\)/);
  assert.match(sql,/AFTER INSERT ON public.members/);
  assert.match(sql,/decision_source='administrator' AND reviewer_id=\(select auth.uid\(\)\)/);
});


test("approved members see and edit only their own verified profile",async()=>{
  const x=account({rows:[{user_id:"u1",first_name:"Fixture",last_name:"Member",created_at:"2026-12-22"}],approvals:[{user_id:"u1",decision:"approved"}]});
  const initial=await inspectAccount(x.client);
  assert.deepEqual(initial.profile,{first:"Fixture",last:"Member",createdAt:"2026-12-22"});
  const updated=await updateOwnProfile(x.client,"  Updated  ","Member");
  assert.equal(updated.profile.first,"Updated");
  assert.deepEqual(x.calls.find(c=>Array.isArray(c)&&c[0]==="update"),["update",{first_name:"Updated",last_name:"Member"}]);
  assert.deepEqual(x.calls.find(c=>Array.isArray(c)&&c[0]==="update_scope"),["update_scope","user_id","u1"]);
  for(const opts of [{rows:[{user_id:"u2",first_name:"Other",last_name:"User"}],approvals:[{user_id:"u2",decision:"approved"}]},{rows:[{user_id:"u1"}],approvals:[{user_id:"u1",decision:"declined"}]},{user:{...confirmed,email_confirmed_at:null}}]){
    const y=account(opts);await assert.rejects(updateOwnProfile(y.client,"New","Name"));assert.ok(!y.calls.some(c=>Array.isArray(c)&&c[0]==="update"));
  }
});
test("welcome dashboard and editorial features preserve existing real navigation and data",()=>{
  const home=read("index.html"),community=read("community.html"),news=read("news/index.html"),members=read("members.html"),preview=read("js/home-directory.js");
  assert.match(home,/href="robots.html#directory"/);
  assert.match(home,/home-directory-preview/);
  assert.match(preview,/MASTER_HUMANOID_CATALOG/);
  assert.match(preview,/catalog.length/);
  assert.doesNotMatch(preview,/innerHTML|payload_kg|runtime_hours/);
  for(const id of ["authSignedOut","authSignedIn","bulletinText","bulletinPosts","imageUpload","videoUpload","mediaPreview"])assert.match(community,new RegExp('id="'+id+'"'));
  for(const id of ["feed-status","news-search","news-topic","news-source","news-sort","news-list"])assert.match(news,new RegExp('id="'+id+'"'));
  assert.match(members,/id="mc-dashboard"[^>]*hidden/);
  assert.match(members,/id="mc-profile-edit"/);
});
