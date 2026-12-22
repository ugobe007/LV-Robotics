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
    ("Robotics & Automation News", "https://roboticsandautomationnews.com/category/robotics/feed/", ("roboticsandautomationnews.com", "www.roboticsandautomationnews.com"), "Industrial automation"),
    ("NASA JPL", "https://www.jpl.nasa.gov/feeds/news/", ("jpl.nasa.gov", "www.jpl.nasa.gov"), "Research"),
    ("arXiv Robotics (preprints)", "https://rss.arxiv.org/rss/cs.RO", ("rss.arxiv.org", "arxiv.org"), "Research"),
]
MAX_BYTES=2_000_000
MAX_STORIES=60
DAYS=14
PER_SOURCE_CAP=12
SOURCE_CAPS={"arXiv Robotics (preprints)":6,"NASA JPL":6}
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
    if source[0] not in {"MIT News","NASA JPL","arXiv Robotics (preprints)"}: return True
    terms=title+" "+urlsplit(url).path.replace("-"," ")
    return bool(re.search(r"\b(robot\w*|humanoid\w*|bipedal|quadruped\w*|autonomous|embodied ai|physical ai|automation|manipulator\w*|robotic\w*|drone\w*|manipulation|vla|robot learning|autonomous driving|locomotion)\b",terms,re.I))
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
    seen_urls=set();seen_titles=set();out=[];counts={}
    for a in sorted(articles,key=lambda a:(a["published_at"],a["source"],a["url"]),reverse=True):
        key=normalize_title(a["title"])
        if a["url"] in seen_urls or key in seen_titles: continue
        publisher=a["source"]
        if counts.get(publisher,0)>=SOURCE_CAPS.get(publisher,PER_SOURCE_CAP): continue
        seen_urls.add(a["url"]);seen_titles.add(key);out.append(a)
        counts[publisher]=counts.get(publisher,0)+1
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
def resend_preview(chosen, output, now):
    """Provider-ready review content only. No API calls or recipient data."""
    path=output/"resend-broadcast.html"
    if not chosen:
        path.unlink(missing_ok=True)
        return None
    esc=lambda value: html.escape(str(value),quote=True)
    cards=[]
    for a in chosen:
        source=next((s for s in SOURCES if s[0]==a.get("source")),None)
        url=canonical(a.get("url"),source[2]) if source else None
        if not url:
            raise ValueError("Unapproved publisher link in newsletter")
        cards.append(f'<tr><td style="padding:20px 0;border-bottom:1px solid #d5e1e5"><p style="margin:0 0 8px;color:#146356;font-size:13px;font-weight:bold">{esc(a["source"])} · {esc(a["published_at"][:10])}</p><h2 style="margin:0 0 10px;font-size:22px;line-height:1.3"><a style="color:#102338;text-decoration:underline" href="{esc(url)}">{esc(a["title"])}</a></h2></td></tr>')
    subject=f"LV Robotics Weekly Brief | {now.date().isoformat()}"
    # Inline email-safe styles; unresolved postal address intentionally gates human review.
    body=f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{esc(subject)}</title></head>
<body style="margin:0;background:#eef2f4;font-family:Arial,sans-serif;color:#102338">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:16px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background:white">
<tr><td style="background:#102338;color:white;padding:30px"><p style="margin:0;color:#aeeabe;font-size:14px;font-weight:bold">LV ROBOTICS · LAS VEGAS</p><h1 style="font-size:34px;line-height:1.1;margin:18px 0">The Weekly Robotics Brief</h1><p style="margin:0;color:#d7e6eb">Week ending {now.date().isoformat()}</p></td></tr>
<tr><td style="padding:26px"><p style="margin:0 0 20px;background:#fff1d1;padding:12px;color:#654000">EDITORIAL DRAFT — remove this notice only after approval.</p><p>Recent robotics headlines from original publishers, selected from our reviewed news edition.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0">{''.join(cards)}</table>
<h2 style="font-size:20px;margin:26px 0 12px">From LV Robotics</h2><p>[Editor: add verified original analysis before approval.]</p>
<p><a href="https://www.lvrobotics.org/news/" style="color:#146356;font-weight:bold">Explore robotics news</a> · <a href="https://www.lvrobotics.org/events.html" style="color:#146356">Events</a> · <a href="https://www.lvrobotics.org/research/" style="color:#146356">Research</a></p></td></tr>
<tr><td style="background:#e7eef1;padding:24px;font-size:13px;color:#344e60"><p>LV Robotics · [Editor: insert valid organizational mailing address]</p><p>You are receiving this newsletter because you opted in to LV Robotics updates.</p><p><a style="color:#146356" href="{{{{{{RESEND_UNSUBSCRIBE_URL}}}}}}">Unsubscribe</a></p></td></tr>
</table></td></tr></table></body></html>"""
    path.write_text(body,encoding="utf-8")
    return {"provider":"resend","kind":"broadcast_draft","subject":subject,
            "html_file":path.name,"send":False,"requires_manual_import":True,
            "required_before_send":["Verify LV Robotics-only opted-in segment and suppressions","Confirm verified sender and mailing address","Replace editor placeholders and approve content","Preview and test unsubscribe in Resend","Explicit owner approval before manual send"]}

def drafts(feed, output, now, edition_source='candidate', edition_sha256=None):
    # Plain-text links and publisher headlines only; a human editor adds original context.
    chosen=[]; per_publisher={}
    for a in sorted((a for a in feed["articles"] if parse_date(a["published_at"])>=now-dt.timedelta(days=7)),key=lambda a:a["published_at"],reverse=True):
        if per_publisher.get(a["source"],0)>=2: continue
        chosen.append(a);per_publisher[a["source"]]=per_publisher.get(a["source"],0)+1
        if len(chosen)>=8: break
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
    resend=resend_preview(chosen,output,now)
    manifest={"schema":1,"status":"review_required" if chosen else "hold_no_stories",
              "source_edition":edition_source,"reviewed_feed_sha256":edition_sha256,
              "week_ending":now.date().isoformat(),"article_count":len(chosen),
              "publishers":sorted({a["source"] for a in chosen}),
              "articles":[{"title":a["title"],"url":a["url"],"source":a["source"],"published_at":a["published_at"]} for a in chosen],
              "approval_checklist":["Open original publisher links and verify facts/dates","Add original LV Robotics commentary","Confirm newsletter recipients have opted in","Approve LinkedIn and X copy separately","Verify live news page before distribution"],
              "resend":resend,"sent":False,"posted":False}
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

