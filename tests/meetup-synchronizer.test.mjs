import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHandler,parseCalendar,PROJECT,FEED} from "../supabase/functions/meetup-sync/sync.mjs";
const now=Date.parse("2026-12-21T18:00:00Z");
const tok="a".repeat(64);
const calendar=(...events)=>["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Fixture//EN",...events,"END:VCALENDAR"].join("\r\n");
const event=(id="99900001",extra="")=>["BEGIN:VEVENT","UID:event_"+id+"@meetup.com","URL:https://www.meetup.com/las-vegas-robotics-meetup/events/"+id+"/","SUMMARY:Robot demo","DTSTART;TZID=America/Los_Angeles:20270114T173000","DTEND;TZID=America/Los_Angeles:20270114T193000","LOCATION:Las Vegas",extra,"END:VEVENT"].filter(Boolean).join("\r\n");
function harness({feed=calendar(event()),existing=[],apply="enabled",project=PROJECT,writeStatus=201,readTotal=existing.length,feedStatus=200}={}) {
  const calls=[];
  const config={MEETUP_SYNC_TOKEN:tok,MEETUP_SYNC_APPLY:apply,SUPABASE_URL:project,SUPABASE_SERVICE_ROLE_KEY:"fixture-key"};
  const handler=createHandler({env:k=>config[k],clock:()=>now,fetcher:async(url,options)=>{
    calls.push({url,options});
    if(url===FEED) return new Response(feed,{status:feedStatus});
    assert.ok(url.startsWith(PROJECT+"/rest/v1/events?"));
    if(options.method==="POST"){
      const rows=JSON.parse(options.body);
      if(writeStatus===201) existing.push(...rows);
      return new Response(JSON.stringify(writeStatus===201?rows.map(r=>({meetup_event_id:r.meetup_event_id})):{error:"fixture-key"}),{status:writeStatus});
    }
    return new Response(JSON.stringify(existing),{headers:{"content-range":"0-"+Math.max(0,existing.length-1)+"/"+(readTotal===undefined?existing.length:readTotal)}});
  }});
  const run=async(mode="preview",token=tok,method="POST")=>{
    const r=await handler(new Request("https://function.test/?mode="+mode,{method,headers:token?{"x-meetup-sync-token":token}: {}}));
    return {status:r.status,...await r.json()};
  };
  return {run,calls,existing};
}
test("winter and summer timezone conversion; folded text and escape handling",()=>{
  const winter=parseCalendar(calendar(event().replace("Robot demo","Robot\\, demo\r\n continued")),now)[0].row;
  assert.equal(winter.title,"Robot, democontinued");
  assert.equal(winter.start_date,"2027-01-15T01:30:00.000Z");
  const summer=parseCalendar(calendar(event().replaceAll("20270114","20270715")),now)[0].row;
  assert.equal(summer.start_date,"2027-07-16T00:30:00.000Z");
});
test("UTC, daylight transition ambiguity and invalid dates",()=>{
  assert.equal(parseCalendar(calendar(event().replace("DTSTART;TZID=America/Los_Angeles:20270114T173000","DTSTART:20270115T013000Z")),now)[0].row.start_date,"2027-01-15T01:30:00.000Z");
  for(const date of ["20270314T023000","20271107T013000","20270230T173000"]) assert.throws(()=>parseCalendar(calendar(event().replace("20270114T173000",date)),now));
});
test("only authenticated POST and explicit valid mode, no networking",async()=>{
  const h=harness();
  assert.equal((await h.run("apply","")).status,403);
  assert.equal((await h.run("apply","b".repeat(64))).status,403);
  assert.equal((await h.run("preview",tok,"GET")).status,405);
  assert.equal((await h.run("preview&group=other")).status,400);
  assert.equal(h.calls.length,0);
});
test("destination and apply kill switch fail before network",async()=>{
  for(const h of [harness({project:"https://other.supabase.co"}),harness({apply:""})]){
    assert.equal((await h.run("apply")).ok,false); assert.equal(h.calls.length,0);
  }
});
test("preview, apply, replay, preserved history and actual insert count",async()=>{
  const old={meetup_event_id:"317541729",title:"Building Humanoids",start_date:"2026-12-11T01:30:00Z",status:"published",image_url:"keep"};
  const h=harness({existing:[old],readTotal:undefined});
  const preview=await h.run();
  assert.equal(preview.eligible,1); assert.equal(preview.inserted,0); assert.equal(h.existing.length,1);
  const apply=await h.run("apply");
  assert.equal(apply.inserted,1); assert.equal(h.existing[0].image_url,"keep");
  assert.equal(h.calls.filter(c=>c.options.method==="POST").length,1);
  const replay=harness({existing:h.existing});
  assert.equal((await replay.run("apply")).inserted,0);
  assert.equal(replay.calls.length,2);
});
test("valid empty feed reports linked upcoming omissions without writes",async()=>{
  const h=harness({feed:calendar(),existing:[{meetup_event_id:"123",status:"published",start_date:"2027-01-15T01:30:00Z"}]});
  const r=await h.run("apply"); assert.equal(r.feed,0); assert.equal(r.inserted,0); assert.deepEqual(r.review,[{id:"123",reason:"missing_from_upcoming_feed"}]); assert.equal(h.calls.length,2);
});
test("manual duplicates, changed existing events and cancellations held",async()=>{
  const row=parseCalendar(calendar(event()),now)[0].row;
  for(const [opts,reason] of [
    [{existing:[{...row,meetup_event_id:null}]},"possible_manual_duplicate"],
    [{existing:[{...row,title:"Edited"}]},"existing_event_changed"],
    [{feed:calendar(event("99900001","STATUS:CANCELLED"))},"cancelled"],
    [{feed:calendar(event("99900001","STATUS:TENTATIVE"))},"tentative"]
  ]){
    const h=harness(opts),r=await h.run("apply");
    assert.equal(r.inserted,0);assert.equal(r.review[0].reason,reason);assert.equal(h.calls.length,2);
  }
});
test("bad or truncated calendar, wrong group, UID mismatch, recurrence and markup fail closed",async()=>{
  for(const feed of ["<html>challenge</html>",calendar(event()).replace("END:VEVENT",""),calendar(event().replace("las-vegas-robotics-meetup","other")),calendar(event().replace("event_99900001","event_99900002")),calendar(event(),event()),calendar(event("99900001","RRULE:FREQ=WEEKLY")),calendar(event().replace("Robot demo","<img src=x>")),calendar(event())+"\nBEGIN:VEVENT"]){
    const h=harness({feed}),r=await h.run("apply");
    assert.equal(r.code,"feed_failed");assert.equal(h.calls.length,1);
  }
});
test("upstream failure, incomplete inventory and conflict never claim success",async()=>{
  assert.equal((await harness({feedStatus:503}).run("apply")).code,"feed_failed");
  assert.equal((await harness({readTotal:10}).run("apply")).code,"database_read_failed");
  const h=harness({writeStatus:409}),r=await h.run("apply");
  assert.equal(r.ok,false);assert.equal(r.write_outcome,"unknown_check_preview");assert.equal(h.existing.length,0);assert.ok(!JSON.stringify(r).includes("fixture-key"));
});
test("browser no longer invokes privileged sync; schedule does not embed keys",()=>{
  const browser=readFileSync("js/admin-events.js","utf8"),admin=readFileSync("admin.html","utf8"),schedule=readFileSync("supabase/schedule-meetup-sync.sql","utf8");
  assert.ok(!browser.includes("/functions/v1/meetup-sync"));assert.ok(admin.includes("Open Meetup calendar"));
  assert.ok(!schedule.includes("<SERVICE_ROLE"));assert.ok(!schedule.includes("net.http_post"));assert.ok(!schedule.includes("vault.decrypted_secrets"));assert.ok(!schedule.includes("cron.schedule("));
});
