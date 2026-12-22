const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("js/membership.js","utf8");
const read = p => fs.readFileSync(p,"utf8");

function harness({available=true, error=null}={}) {
  const events = {}, values = new Map([["firstName","Fixture"],["lastName","Member"],["email","fixture@example.invalid"],["emailConsent","on"],["privacyConsent","on"]]);
  const button = {disabled:true}, message = {}, calls = [], redirects = [];
  const form = {querySelector:()=>button,addEventListener:(n,fn)=>events[n]=fn,reportValidity:()=>true};
  const window = {location:{assign:p=>redirects.push(p)},supabase:available?{createClient:()=>({from:table=>({insert:async rows=>{calls.push({table,rows});return {error};}})})}:undefined};
  const ctx = vm.createContext({window,document:{addEventListener:(n,fn)=>events[n]=fn,getElementById:id=>id==="membershipForm"?form:message},FormData:class{get(k){return values.get(k)??null;}getAll(){return ["ai"];}}});
  vm.runInContext('const SUPABASE_URL="existing"; const SUPABASE_ANON_KEY="existing";',ctx);
  vm.runInContext(source,ctx);
  events.DOMContentLoaded();
  return {button,message,calls,redirects,submit:()=>events.submit({preventDefault(){}})};
}
test("signup coexists with legacy globals and sends only insert",async()=>{
  const h=harness(); assert.equal(h.button.disabled,false); await h.submit(); assert.equal(h.calls.length,1); assert.equal(h.calls[0].table,"members"); assert.equal(h.calls[0].rows[0].email,"fixture@example.invalid"); assert.equal(h.calls[0].rows[0].profile_photo_url,null); assert.deepEqual(h.redirects,["welcome.html"]);
});
test("unavailable SDK fails closed, no writes",async()=>{
  const h=harness({available:false}); assert.equal(h.button.disabled,true); await h.submit(); assert.equal(h.calls.length,0); assert.match(h.message.textContent,/unavailable/);
});
test("failed insert does not claim success or reveal server error",async()=>{
  const h=harness({error:{message:"internal fixture details"}}); await h.submit(); assert.equal(h.redirects.length,0); assert.equal(h.button.disabled,false); assert.doesNotMatch(h.message.textContent,/internal fixture/);
});
test("no duplicate message id, no default GET or public photo upload",()=>{
  const m=read("membership.html"); assert.equal((m.match(/id="formMessage"/g)||[]).length,1); assert.match(m,/method="post"/); assert.match(m,/<button type="submit"[^>]*disabled/); assert.doesNotMatch(source,/getPublicUrl|\.select\(/);
});
test("Member Center links and review boundary",()=>{
  const m=read("members.html"); for(const link of ["community.html","events.html","research/","news/","membership.html","https://www.ces.tech/reginfo","mailto:info@lvrobotics.org?subject="]) assert.ok(m.includes(link),link);
  assert.match(m,/review requests individually/); assert.match(m,/nothing is sent automatically/); assert.doesNotMatch(m,/<form|<script|\.pdf/);
  for(const f of ["index.html","community.html","membership.html"]) assert.match(read(f),/href="members.html"/);
  assert.match(read("Dockerfile"),/COPY members.html/);
});
