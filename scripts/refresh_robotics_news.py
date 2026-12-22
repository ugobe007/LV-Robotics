#!/usr/bin/env python3
"""Bounded publisher RSS/Atom collection. No production services, secrets or AI calls.

Only metadata is retained, never descriptions, full text, or publisher images.
Live requests are restricted to configured publisher hosts. Output is a review candidate.
"""
import argparse, datetime as dt, email.utils, hashlib, html, json, re, sys
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler
from xml.etree import ElementTree as ET

SOURCES = [
    ("The Robot Report", "https://www.therobotreport.com/feed/", ("therobotreport.com", "www.therobotreport.com"), "Robotics industry"),
    ("IEEE Spectrum", "https://spectrum.ieee.org/feeds/topic/robotics.rss", ("spectrum.ieee.org",), "Robotics industry"),
    ("MIT News", "https://news.mit.edu/topic/mitrobotics-rss.xml", ("news.mit.edu",), "Research"),
    ("CMU Robotics Institute", "https://www.ri.cmu.edu/news/feed", ("www.ri.cmu.edu", "ri.cmu.edu"), "Research"),
]
MAX_BYTES=2_000_000
MAX_STORIES=60
DAYS=14
UTC=dt.timezone.utc

def iso(date): return date.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00","Z")
def parse_date(value):
    try: date=dt.datetime.fromisoformat(value.replace("Z","+00:00"))
    except (ValueError,AttributeError):
        try: date=email.utils.parsedate_to_datetime(value)
        except (TypeError,ValueError,OverflowError): return None
    if date is None or date.tzinfo is None: return None
    return date.astimezone(UTC)
def canonical(url, hosts):
    try:
        p=urlsplit(url)
        if p.scheme!="https" or p.hostname not in hosts or p.username or p.password or p.port not in (None,443): return None
        q=[(k,v) for k,v in parse_qsl(p.query,keep_blank_values=True) if not k.lower().startswith("utm_") and k.lower() not in {"fbclid","gclid","ref"}]
        return urlunsplit(("https",p.hostname,p.path or "/",urlencode(q),""))
    except (ValueError,AttributeError): return None
class PublisherRedirect(HTTPRedirectHandler):
    def __init__(self, hosts): self.hosts=hosts
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        if not canonical(newurl,self.hosts): raise ValueError("redirect outside configured publisher")
        return super().redirect_request(req,fp,code,msg,headers,newurl)
def download(url,hosts):
    opener=build_opener(PublisherRedirect(hosts))
    with opener.open(Request(url,headers={"User-Agent":"LVRoboticsNews/1.0 (editorial RSS reader; https://www.lvrobotics.org/contact.html)","Accept":"application/rss+xml, application/atom+xml, application/xml, text/xml"}),timeout=10) as response:
        if not canonical(response.geturl(),hosts): raise ValueError("unexpected publisher")
        content=response.read(MAX_BYTES+1)
    if len(content)>MAX_BYTES: raise ValueError("oversized feed")
    return content
def clean_title(text):
    return re.sub(r"\s+"," ",html.unescape(re.sub(r"<[^>]*>","",text or ""))).strip()[:250]
def topic(title,default):
    t=title.lower()
    if re.search(r"\bhumanoid|bipedal",t): return "Humanoids"
    if re.search(r"physical ai|embodied|foundation model|robot learning|robotic learning",t): return "Physical AI"
    if re.search(r"warehouse|manufactur|industrial|automation|logistics",t): return "Industrial automation"
    return default
def relevant(title,url,source):
    # MIT is a broad research publisher even when its topic feed is robotics.
    # Ambiguous headlines stay off the automated edition pending manual review.
    if source[0]!="MIT News": return True
    terms=title+" "+urlsplit(url).path.replace("-"," ")
    return bool(re.search(r"\b(robot\w*|humanoid\w*|bipedal|quadruped\w*|autonomous|embodied ai|physical ai|automation|manipulator\w*|robotic\w*|drone\w*)\b",terms,re.I))
def parse_feed(content,source,now):
    if b"<!DOCTYPE" in content.upper() or b"<!ENTITY" in content.upper(): raise ValueError("DTD/entity feed rejected")
    root=ET.fromstring(content)
    name,_,hosts,default=source
    items=root.findall(".//item")+root.findall(".//{*}entry")
    if not items and root.tag.split("}")[-1] not in ("rss","feed","RDF"): raise ValueError("not RSS/Atom")
    out=[]
    for item in items[:100]:
        title=clean_title(item.findtext("title") or item.findtext("{*}title"))
        link=item.findtext("link")
        if not link:
            link=next((a.get("href") for a in item.findall("{*}link") if a.get("rel","alternate")=="alternate"),None)
        url=canonical(link,hosts)
        date=parse_date(item.findtext("pubDate") or item.findtext("{*}published") or item.findtext("{*}updated") or item.findtext("{*}date"))
        if not title or not url or not date or date>now+dt.timedelta(hours=2) or date<now-dt.timedelta(days=DAYS): continue
        if not relevant(title,url,source): continue
        out.append({"id":hashlib.sha256(url.encode()).hexdigest()[:20],"title":title,"url":url,"source":name,"published_at":iso(date),"topic":topic(title,default)})
    return out
def normalize_title(text): return re.sub(r"[^a-z0-9]+"," ",text.lower()).strip()
def dedupe(articles):
    seen_urls=set();seen_titles=set();out=[]
    for a in sorted(articles,key=lambda a:(a["published_at"],a["source"],a["url"]),reverse=True):
        key=normalize_title(a["title"])
        if a["url"] in seen_urls or key in seen_titles: continue
        seen_urls.add(a["url"]);seen_titles.add(key);out.append(a)
    return out[:MAX_STORIES]
def approved_previous(path,now):
    if not path.exists(): return []
    data=json.loads(path.read_text())
    allowed={s[0]:s for s in SOURCES}
    out=[]
    for a in data.get("articles",[]):
        source=allowed.get(a.get("source"));date=parse_date(a.get("published_at"))
        if not source or not date or not now-dt.timedelta(days=DAYS)<=date<=now+dt.timedelta(hours=2):continue
        url=canonical(a.get("url"),source[2]); title=clean_title(a.get("title"))
        if url and title and relevant(title,url,source):out.append({"id":hashlib.sha256(url.encode()).hexdigest()[:20],"title":title,"url":url,"source":source[0],"published_at":iso(date),"topic":topic(title,source[3])})
    return out
def drafts(feed, output, now, edition_source='candidate', edition_sha256=None):
    # Plain-text links and publisher headlines only; a human editor adds original context.
    chosen=sorted((a for a in feed["articles"] if parse_date(a["published_at"])>=now-dt.timedelta(days=7)),key=lambda a:a["published_at"],reverse=True)[:8]
    text=["# LV Robotics Weekly Robotics Brief — EDITORIAL DRAFT","",f"Week ending {now.date().isoformat()}","","Review original articles, add original LV Robotics perspective, then approve before sending or publishing.",""]
    text.extend([f"Source edition: {edition_source} — verify all links and dates before approval.","", "## Headlines to review", ""])
    for a in chosen:
        text.extend([f"- {a['title']} — {a['source']} ({a['published_at'][:10]})",f"  {a['url']}"])
    if not chosen:text.append("No eligible headlines this week; do not send.")
    text.extend(["", "## LV Robotics perspective (editor to complete)", "- What practical deployment lesson is relevant to Southern Nevada?", "- What question should members discuss at the next meetup?", "", "More: https://www.lvrobotics.org/news/", ""])
    (output/"newsletter-draft.md").write_text("\n".join(text))
    li=["DRAFT — REVIEW REQUIRED","LV Robotics | Weekly robotics news",""]
    for a in chosen[:4]:li.append(f"• {a['title']} — {a['source']}\n{a['url']}")
    li+=["","Explore the news: https://www.lvrobotics.org/news/"]
    if not chosen:li=["DRAFT — No eligible headlines; do not publish."]
    (output/"linkedin-draft.txt").write_text("\n".join(li)+"\n")
    x=[]
    for a in chosen[:4]:
        prefix="LV Robotics | "+a["source"]+": "
        # URL is counted as a t.co length of 23; cut conservative headline length.
        budget=280-len(prefix)-24
        headline=a["title"] if len(a["title"])<=budget else a["title"][:max(0,budget-1)].rstrip()+"…"
        x.append(prefix+headline+" "+a["url"])
    (output/"x-drafts.json").write_text(json.dumps({"status":"review_required","source_edition":edition_source,"posts":x},ensure_ascii=False,indent=2)+"\n")
    manifest={"schema":1,"status":"review_required" if chosen else "hold_no_stories",
              "source_edition":edition_source,"reviewed_feed_sha256":edition_sha256,
              "week_ending":now.date().isoformat(),"article_count":len(chosen),
              "publishers":sorted({a["source"] for a in chosen}),
              "articles":[{"title":a["title"],"url":a["url"],"source":a["source"],"published_at":a["published_at"]} for a in chosen],
              "approval_checklist":["Open original publisher links and verify facts/dates","Add original LV Robotics commentary","Confirm newsletter recipients have opted in","Approve LinkedIn and X copy separately","Verify live news page before distribution"],
              "sent":False,"posted":False}
    (output/"editorial-review.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n")
def reviewed_drafts(previous,output,now,source_label="previous reviewed feed"):
    output.mkdir(parents=True,exist_ok=True)
    sha=hashlib.sha256(previous.read_bytes()).hexdigest() if previous.exists() else None
    drafts({"articles":dedupe(approved_previous(previous,now))},output,now,source_label,sha)
def collect(previous,output,weekly=False):
    now=dt.datetime.now(UTC);articles=[];health=[]
    for source in SOURCES:
        try:
            found=parse_feed(download(source[1],source[2]),source,now)
            health.append({"source":source[0],"status":"ok","articles":len(found)})
            articles.extend(found)
        except Exception as exc:
            # No remote content or error details in the public snapshot.
            print(f"{source[0]}: {type(exc).__name__}",file=sys.stderr)
            health.append({"source":source[0],"status":"unavailable","articles":0})
    output.mkdir(parents=True,exist_ok=True)
    (output/"source-health.json").write_text(json.dumps(health,indent=2)+"\n")
    fresh=dedupe(articles)
    if not fresh:
        print("No eligible fresh items; existing edition must not be overwritten.",file=sys.stderr)
        if weekly: reviewed_drafts(previous,output,now,"previous reviewed feed; collection unavailable")
        return 2
    feed={"schema":1,"generated_at":iso(now),"sources":health,"articles":dedupe(fresh+approved_previous(previous,now))}
    (output/"feed.json").write_text(json.dumps(feed,ensure_ascii=False,indent=2)+"\n")
    if weekly:reviewed_drafts(previous,output,now)
    print(f"Collected {len(fresh)} fresh headlines; {len(feed['articles'])} in candidate.")
    return 0
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--previous",type=Path,default=Path("news/feed.json"));p.add_argument("--output",type=Path,default=Path("news-preview"));p.add_argument("--weekly",action="store_true");p.add_argument("--reviewed-only",action="store_true",help="Generate offline drafts from approved feed only")
    args=p.parse_args()
    if args.reviewed_only:
        reviewed_drafts(args.previous,args.output,dt.datetime.now(UTC))
        sys.exit(0)
    sys.exit(collect(args.previous,args.output,args.weekly))
