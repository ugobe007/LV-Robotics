// Server-only, no third-party runtime dependencies.
export const PROJECT = "https://ubanpswucfkdvixityoe.supabase.co";
export const GROUP = "las-vegas-robotics-meetup";
export const FEED = "https://www.meetup.com/" + GROUP + "/events/ical/";
const MAX_BYTES = 512 * 1024;
const REQUIRED = new Set(["UID", "URL", "SUMMARY", "DTSTART", "DTEND", "LOCATION", "STATUS", "RRULE", "RECURRENCE-ID", "RDATE", "EXDATE"]);
const fail = (code) => { throw new Error(code); };
const clean = (v) => v.replace(/\\([nN,;\\])/g, (_, c) => /n/i.test(c) ? " " : c).trim();
function plain(v, limit) {
  const s = clean(v);
  // Imported strings may reach older HTML renderers. Fail closed on markup.
  if (s.length > limit || /[<>\x00-\x1f\x7f]/.test(s)) fail("unsafe_event_text");
  return s;
}
function instant(value, params) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
  if (!m) fail("unsupported_event_date");
  const [, y, mo, d, h, min, s, z] = m;
  const iso = y+"-"+mo+"-"+d+"T"+h+":"+min+":"+s;
  const ms = Date.parse(iso+"Z");
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0,19) !== iso) fail("invalid_event_date");
  if (z === "Z" && !params) return new Date(ms).toISOString();
  if (z || !/^TZID="?America\/Los_Angeles"?$/i.test(params)) fail("unsupported_event_timezone");
  const formatter = new Intl.DateTimeFormat("sv-SE", {timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
  const options = [7,8].map(offset => new Date(ms+offset*3600000)).filter(date => formatter.format(date).replace(" ","T")===iso);
  if (options.length !== 1) fail("ambiguous_or_invalid_local_time");
  return options[0].toISOString();
}
function mapEvent(p, now) {
  const val = (k) => p.get(k)?.value || "";
  if (["RRULE","RECURRENCE-ID","RDATE","EXDATE"].some(k=>p.has(k))) fail("unsupported_recurrence");
  const url = /^https:\/\/(?:www\.)?meetup\.com\/las-vegas-robotics-meetup\/events\/([0-9]{1,20})\/?(?:\?[^#]*)?$/.exec(val("URL"));
  const uid = /^(?:event[_-]?)?([0-9]{1,20})@meetup\.com$/i.exec(val("UID"));
  if (!url || !uid || uid[1] !== url[1]) fail("unverified_event_identity");
  const id = url[1];
  const status = val("STATUS").toUpperCase();
  if (status && !["CONFIRMED","TENTATIVE","CANCELLED"].includes(status)) fail("unknown_event_status");
  if (status === "CANCELLED" || status === "TENTATIVE") return {id, held: status.toLowerCase()};
  const title = plain(val("SUMMARY"), 250);
  if (!title || !p.has("DTSTART") || !p.has("DTEND")) fail("incomplete_event");
  const start = instant(val("DTSTART"),p.get("DTSTART").params);
  const end = instant(val("DTEND"),p.get("DTEND").params);
  if (end <= start) fail("invalid_event_duration");
  if (Date.parse(start) <= now) return {id, held:"past_or_started"};
  const location = plain(val("LOCATION"),250) || null;
  return {id,row:{
    meetup_event_id:id, source:"meetup", slug:"meetup-"+id, title,
    description:null, short_description:null, category:"Meetup", status:"published",
    start_date:start, end_date:end, location_name:location, location_address:location,
    location_type:location && /online|link visible/i.test(location) ? "online" : "in_person",
    organizer_name:"Las Vegas Robotics Meetup", registration_required:true,
    registration_url:"https://www.meetup.com/"+GROUP+"/events/"+id+"/",
    synced_at:new Date(now).toISOString()
  }};
}
export function parseCalendar(raw, now=Date.now()) {
  const lines=raw.replace(/^\uFEFF/,"").replace(/\r?\n[ \t]/g,"").trim().split(/\r?\n/);
  if (lines[0]!=="BEGIN:VCALENDAR" || lines.at(-1)!=="END:VCALENDAR") fail("invalid_calendar");
  const stack=[], records=[], ids=new Set(); let event=null, version=false;
  for (const line of lines) {
    if (!line) continue;
    const idx=line.indexOf(":");
    if (idx<1) fail("malformed_calendar_line");
    const [key,...params]=line.slice(0,idx).split(";");
    const name=key.toUpperCase(), value=line.slice(idx+1);
    if (name==="BEGIN") {
      const parent=stack.at(-1);
      if ((!parent && value!=="VCALENDAR") || (parent==="VCALENDAR" && !["VEVENT","VTIMEZONE"].includes(value)) || (parent==="VEVENT" && value!=="VALARM") || (parent==="VTIMEZONE" && !["STANDARD","DAYLIGHT"].includes(value)) || (parent && !["VCALENDAR","VEVENT","VTIMEZONE"].includes(parent))) fail("unsupported_calendar_component");
      if (value==="VEVENT") event=new Map();
      stack.push(value); continue;
    }
    if (name==="END") {
      if (stack.pop()!==value) fail("unbalanced_calendar");
      if (value==="VEVENT") {
        const item=mapEvent(event,now);
        if (ids.has(item.id)) fail("duplicate_feed_id");
        ids.add(item.id); records.push(item); event=null;
        if (records.length>100) fail("too_many_events");
      }
      if (value==="VCALENDAR" && line!==lines.at(-1)) fail("multiple_calendars");
      continue;
    }
    if (!stack.length) fail("outside_calendar");
    if (stack.at(-1)==="VCALENDAR" && name==="VERSION" && value==="2.0") version=true;
    if (stack.at(-1)==="VEVENT" && REQUIRED.has(name)) {
      if (event.has(name)) fail("duplicate_event_property");
      event.set(name,{value,params:params.join(";")});
    }
  }
  if (stack.length || !version || lines.filter(x=>x==="BEGIN:VCALENDAR").length!==1) fail("invalid_calendar");
  return records;
}
async function boundedText(res, max=MAX_BYTES) {
  if (!res.ok || !res.body) fail("upstream_http_error");
  const reader=res.body.getReader(); let size=0; const decoder=new TextDecoder("utf-8",{fatal:true}); let result="";
  try {
    while (true) {
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if (size>max) fail("response_too_large");
      result+=decoder.decode(value,{stream:true});
    }
    return result+decoder.decode();
  } finally { await reader.cancel().catch(()=>{}); }
}
const json = (status, body) => new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
function matchesToken(expected, supplied) {
  if (!/^[a-f0-9]{64}$/.test(expected||"") || !/^[a-f0-9]{64}$/.test(supplied||"")) return false;
  let diff=0;
  for(let i=0;i<64;i++) diff |= expected.charCodeAt(i)^supplied.charCodeAt(i);
  return diff===0;
}
const norm = v => String(v||"").trim().toLowerCase().replace(/\s+/g," ");
const sameTime = (a,b) => Date.parse(a)===Date.parse(b);
export function planImports(records, existing, now) {
  const inserts=[], review=[]; let unchanged=0;
  const feedIds=new Set(records.map(x=>x.id));
  for(const event of records) {
    const matches=existing.filter(e=>e.meetup_event_id===event.id);
    if(matches.length>1) fail("duplicate_database_id");
    if(event.held) {
      if(event.held!=="past_or_started") review.push({id:event.id,reason:event.held});
      continue;
    }
    const row=event.row, old=matches[0];
    if(old) {
      if (old.status!=="published" || norm(old.title)!==norm(row.title) || !sameTime(old.start_date,row.start_date) || !sameTime(old.end_date,row.end_date) || norm(old.location_name)!==norm(row.location_name)) review.push({id:event.id,reason:"existing_event_changed"});
      else unchanged++;
      continue;
    }
    if([...existing,...inserts].some(e=>e.slug===row.slug || (norm(e.title)===norm(row.title) && sameTime(e.start_date,row.start_date)) || (typeof e.registration_url==="string" && new RegExp("/events/"+event.id+"(?:[/?#]|$)").test(e.registration_url)))) {
      review.push({id:event.id,reason:"possible_manual_duplicate"}); continue;
    }
    inserts.push(row);
  }
  for(const old of existing) if(old.meetup_event_id && old.status==="published" && Date.parse(old.start_date)>now && !feedIds.has(old.meetup_event_id)) review.push({id:old.meetup_event_id,reason:"missing_from_upcoming_feed"});
  return {inserts,review,unchanged};
}
export function createHandler({env,fetcher=fetch,clock=Date.now}) {
  return async req => {
    if(req.method!=="POST") return json(405,{ok:false,code:"post_required"});
    if(!matchesToken(env("MEETUP_SYNC_TOKEN"),req.headers.get("x-meetup-sync-token"))) return json(403,{ok:false,code:"forbidden"});
    const params=new URL(req.url).searchParams;
    const mode=params.get("mode")||"preview";
    if(!["preview","apply"].includes(mode) || [...params.keys()].some(k=>k!=="mode") || params.getAll("mode").length>1) return json(400,{ok:false,code:"invalid_mode"});
    if(env("SUPABASE_URL")!==PROJECT) return json(503,{ok:false,code:"wrong_project"});
    if(mode==="apply" && env("MEETUP_SYNC_APPLY")!=="enabled") return json(403,{ok:false,code:"apply_disabled"});
    const key=env("SUPABASE_SERVICE_ROLE_KEY");
    if(!key) return json(503,{ok:false,code:"missing_server_credential"});
    let phase="feed";
    try {
      const now=clock();
      const res=await fetcher(FEED,{redirect:"error",signal:AbortSignal.timeout(15000),headers:{Accept:"text/calendar","User-Agent":"LV-Robotics-Calendar/2.0"}});
      const records=parseCalendar(await boundedText(res),now);
      phase="database_read";
      const endpoint=PROJECT+"/rest/v1/events";
      const headers={apikey:key,Authorization:"Bearer "+key};
      const read=await fetcher(endpoint+"?select=meetup_event_id,slug,title,start_date,end_date,location_name,status,registration_url&limit=1001",{headers:{...headers,Prefer:"count=exact"},redirect:"error",signal:AbortSignal.timeout(10000)});
      const existing=JSON.parse(await boundedText(read,2*1024*1024));
      // Require a complete read; the normal PostgREST cap is 1000.
      const total=read.headers.get("content-range")?.match(/\/(\d+)$/)?.[1];
      if(!Array.isArray(existing)||existing.length>=1000||total===undefined||Number(total)!==existing.length) fail("inventory_limit_or_incomplete_read");
      const plan=planImports(records,existing,now);
      let inserted=0;
      if(mode==="apply" && plan.inserts.length) {
        phase="database_insert";
        // Plain INSERT only. No slug fallback, updates, deletes, or merge duplicates.
        // The verified unique Meetup ID/slug indexes reject overlapping requests.
        const write=await fetcher(endpoint+"?select=meetup_event_id",{method:"POST",headers:{...headers,"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify(plan.inserts),redirect:"error",signal:AbortSignal.timeout(15000)});
        const rows=JSON.parse(await boundedText(write));
        if(!Array.isArray(rows)||rows.length!==plan.inserts.length||plan.inserts.some(r=>!rows.some(x=>x.meetup_event_id===r.meetup_event_id))) fail("write_confirmation_mismatch");
        inserted=rows.length;
      }
      return json(200,{ok:true,mode,feed:records.length,eligible:plan.inserts.length,inserted,unchanged:plan.unchanged,review:plan.review,at:new Date(now).toISOString()});
    } catch {
      // Never return provider bodies, credentials, or stack traces. On a write
      // timeout the database commit may be unknown; rerun preview before apply.
      return json(502,{ok:false,code:phase+"_failed",write_outcome:phase==="database_insert"?"unknown_check_preview":"not_attempted"});
    }
  };
}
