#!/usr/bin/env python3
"""Prepare a website-only edition in a worktree; never deploy, send, or push."""
import argparse
import datetime as dt
import html
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

DESKS = {"Physical AI", "Robots at Work", "Humanoid Watch", "Las Vegas Robotics", "LV Robotics Research"}
def require(ok, message):
    if not ok:
        raise ValueError(message)
def day(s):
    require(isinstance(s, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", s), "invalid date")
    return dt.date.fromisoformat(s)
def bounded(s, limit, optional=False):
    require(isinstance(s,str) and (optional or bool(s.strip())) and len(s)<=limit and not any(ord(c)<32 and c not in "\n\t\r" for c in s), "invalid text")
    return s
def safe_url(s):
    bounded(s,1500)
    require(not re.search(r"\s|\\",s), "unsafe source URL")
    u=urlsplit(s)
    require(u.scheme=="https" and u.hostname and "." in u.hostname and not u.username and not u.password and u.port is None, "unsafe source URL")
    return s
def validate(p):
    require(isinstance(p,dict) and set(p)=={"schema","type","date","title","stories","feature","perspective","approved"}, "unexpected release fields")
    require(type(p["schema"]) is int and p["schema"]==1 and p["type"]=="lv-editorial-release" and p["approved"] is True,"not an approved edition")
    edition=day(p["date"])
    require(edition<=dt.datetime.now(dt.timezone.utc).date(), "future edition")
    bounded(p["title"],150); bounded(p["perspective"],4000,True)
    require(isinstance(p["stories"],list) and 1<=len(p["stories"])<=12,"select 1–12 stories")
    seen=set()
    for n in p["stories"]:
        require(isinstance(n,dict) and set(n)=={"title","url","source","date","section","evidence","background","analysis"},"invalid story fields")
        link=safe_url(n["url"]); require(link not in seen,"duplicate story");seen.add(link)
        source_day=day(n["date"]);require(source_day<=edition,"future story")
        require(type(n["background"]) is bool and (source_day>=edition-dt.timedelta(days=6) or n["background"]), "stale story must be labeled background")
        require(n["section"] in DESKS,"unknown desk")
        for k,limit in [("title",300),("source",120),("evidence",300),("analysis",2000)]:bounded(n[k],limit)
    require(p["feature"] in seen,"featured story not selected")
    return p

esc=html.escape
def shell(title,body,depth):
    pre="../"*depth
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{esc(title)} | LV Robotics</title>
<link rel="stylesheet" href="{pre}css/editorial-archive.css?v=1"></head>
<body><header><a class="brand" href="{pre}index.html"><img src="{pre}images/lv-robot-icon-visor-dark.svg" width="46" height="38" alt="">LV Robotics</a><nav aria-label="Navigation"><a href="{pre}events.html">Events</a><a href="{pre}research/">Research</a><a href="{pre}news/">News</a><a href="{pre}community.html">Community</a><a href="{pre}vision.html">Vision 2040</a><a href="{pre}members.html#newsletter">Subscribe</a></nav></header>
<main>{body}</main><footer>LV Robotics · The Weekly Brief</footer></body></html>
"""
def issue_html(p):
    stories=[]
    for i,n in enumerate(p["stories"],1):
        background=" · Background" if n["background"] else ""
        stories.append(f'<article id="story-{i}"><p class="meta">{esc(n["section"])} · {esc(n["date"])}{background}</p><h2>{esc(n["title"])}</h2><p class="evidence">{esc(n["evidence"])}</p><p class="analysis">{esc(n["analysis"])}</p><a href="{esc(n["url"],quote=True)}" rel="noopener noreferrer">Original source: {esc(n["source"])}</a></article>')
    perspective=f'<article><p class="meta">Leadership commentary</p><h2>The President’s Perspective</h2><p class="analysis">{esc(p["perspective"])}</p></article>' if p["perspective"].strip() else ''
    return shell(p["title"],f'<p><a href="index.html">All editions</a></p><p class="meta">LV Robotics Weekly Brief · {esc(p["date"])}</p><h1>{esc(p["title"])}</h1><p>Editorial analysis and original-source links. Evidence categories are not independent proof of commercial performance.</p>'+"".join(stories)+perspective,2)
def archive_html(entries):
    cards=''.join(f'<article><p class="meta">{esc(n["date"])}</p><h2><a href="{esc(n["path"],quote=True)}">{esc(n["title"])}</a></h2><p>{esc(n["headline"])}</p></article>' for n in entries)
    # Issue 01 is the existing, separately authored editorial feature; do not duplicate it.
    return shell("Weekly Brief archive",'<p class="meta">Research · Physical AI · Industry</p><h1>The Weekly Brief archive</h1><p>Published editions from LV Robotics. Explore the original analysis and source links.</p><label for="edition-search">Search editions</label><input type="search" id="edition-search" placeholder="Search date, title or featured story"><div id="edition-list">'+cards+'<article><p class="meta">December 22, 2026 · Issue 01</p><h2><a href="../#issue-01">The First Edition</a></h2><p>Can Physical AI finish the job? · Las Vegas robotics · CES watch</p></article></div><script src="../../js/editorial-archive.js?v=1" defer></script>',2)
def prepare(p, dest):
    p=validate(p);dest.mkdir(parents=True,exist_ok=True)
    manifest=dest/"editions.json"
    entries=json.loads(manifest.read_text()) if manifest.exists() else []
    require(isinstance(entries,list),"invalid archive manifest")
    name=p["date"]+".html";target=dest/name
    require(not target.exists() and not any(n["date"]==p["date"] for n in entries),"an edition for this date already exists; corrections require a separate reviewed PR")
    i=next(i for i,n in enumerate(p["stories"],1) if n["url"]==p["feature"]); featured=p["stories"][i-1]
    entries.append({"date":p["date"],"title":p["title"],"headline":featured["title"],"path":name,"story":i})
    entries.sort(key=lambda x:x["date"],reverse=True)
    latest=entries[0]
    generated={target:issue_html(p),manifest:json.dumps(entries,ensure_ascii=False,indent=2)+"\n",dest/"index.html":archive_html(entries),dest/"featured.json":json.dumps({"schema":1,"date":latest["date"],"title":latest["headline"],"path":latest["path"]+"#story-"+str(latest["story"])},ensure_ascii=False,indent=2)+"\n"}
    for path,content in generated.items():path.write_text(content,encoding="utf-8")
    return list(generated)
def main():
    a=argparse.ArgumentParser(description=__doc__);a.add_argument("packet",type=Path);a.add_argument("--prepare",action="store_true",help="write website files locally for review"); args=a.parse_args()
    require(args.packet.stat().st_size<=65000,"release packet too large")
    p=validate(json.loads(args.packet.read_text(encoding="utf-8")))
    if args.prepare:
        root=Path(__file__).resolve().parents[1]
        for path in prepare(p,root/"news/briefs"): print(path.relative_to(root))
    else: print("VALIDATED only; no files changed. Run with --prepare to produce local website files.")
if __name__=="__main__":main()
