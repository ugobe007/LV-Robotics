#!/usr/bin/env python3
"""Evidence-first desk. Offline only: no article fetch, generation API, write to public feed or delivery."""
import argparse
import collections
import datetime as dt
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from refresh_robotics_news import SOURCES, canonical, parse_date, clean_title, dedupe, topic

DESKS = (
    "Physical AI", "Robots at Work", "Humanoid Watch",
    "Las Vegas Robotics", "LV Robotics Research", "The President's Perspective",
)
PROMPTS = {
    "Physical AI": "What task, evaluation protocol, failure rate and comparison baseline were actually reported?",
    "Robots at Work": "Is this a demonstration, pilot, delivery, commercial service or verified sustained production? What remains unknown?",
    "Humanoid Watch": "What task and hardware configuration were tested? What are repeatability, throughput and intervention rates?",
    "Las Vegas Robotics": "What is the documented local connection? Who is involved and what can members do next?",
    "LV Robotics Research": "Is this a preprint, peer-reviewed work or institutional report? What did the study measure?",
    "The President's Perspective": "Bob to write or approve original commentary; do not infer his opinion or attribute a quote.",
}
REGISTRY = {s[0]: s for s in SOURCES}
EVIDENCE_TYPES = {"developer research report", "university research report", "company announcement", "independent reporting", "editorial research", "community event"}
NOTE_HOSTS = {"www.pi.website","pi.website","news.mit.edu","www.minebeamitsumi.com","www.globenewswire.com","www.reuters.com","www.lvrobotics.org","www.meetup.com","americas.kyocera.com","ifr.org"}

def load(path):
    data=json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data,dict) or data.get("schema")!=1: raise ValueError("invalid schema: "+path.name)
    return data

def digest(path): return hashlib.sha256(path.read_bytes()).hexdigest()

def classify(title, source, category):
    t=title.lower()
    if re.search(r"\b(las vegas|southern nevada|henderson, nevada)\b",t): return "Las Vegas Robotics"
    if source=="arXiv Robotics (preprints)": return "LV Robotics Research"
    if re.search(r"\b(physical ai|embodied ai|robot learning|foundation models?|vision.language.action)\b",t): return "Physical AI"
    if category=="Humanoids" or re.search(r"\b(humanoids?|bipedal)\b",t): return "Humanoid Watch"
    if category=="Research": return "LV Robotics Research"
    return "Robots at Work"

def signal(title, source):
    if source=="arXiv Robotics (preprints)": return "preprint; not peer review or operational proof"
    if re.search(r"\b(raises?|funding|financing|investment|venture|acquisition)\b",title,re.I): return "funding/business context; not deployment evidence"
    if re.search(r"\b(interview|trends?|why|analysis|opinion)\b",title,re.I): return "analysis/industry context; not deployment evidence"
    if re.search(r"\b(partners?|partnership|strategic partner|joins)\b",title,re.I): return "partnership context; commercial operation not established"
    if re.search(r"\b(pilots?|trials?|tests?|demo\w*|prototype\w*)\b",title,re.I): return "trial/demo mentioned; verify scope"
    if re.search(r"\b(plans?|announc\w*|will|unveil\w*|launch\w*)\b",title,re.I): return "announcement mentioned; verify actual status"
    if re.search(r"\b(deliver\w*|deploy\w*|install\w*|operat\w*)\b",title,re.I): return "deployment-related wording; verify evidence and stage"
    return "headline only; evidence not assessed"

def feed_records(path, now, days):
    if not path or not path.exists(): return []
    rows=load(path).get("articles")
    if not isinstance(rows,list): raise ValueError("invalid articles")
    out=[]
    for a in rows:
        if not isinstance(a,dict): continue
        src=REGISTRY.get(a.get("source"))
        date=parse_date(a.get("published_at"))
        title=clean_title(a.get("title")) if isinstance(a.get("title"),str) else ""
        url=canonical(a.get("url"),src[2]) if src else None
        if not (title and url and date and now-dt.timedelta(days=days)<=date<=now+dt.timedelta(hours=2)): continue
        category=topic(title,src[3])
        out.append(dict(id=hashlib.sha256(url.encode()).hexdigest()[:20],title=title,url=url,source=src[0],published_at=date.isoformat(),topic=category))
    return dedupe(out)

def note_records(path,now):
    if not path or not path.exists(): return []
    notes=load(path)
    if notes.get("status")!="review_required" or not isinstance(notes.get("notes"),list): raise ValueError("invalid editor notes")
    out=[];seen=set()
    for n in notes["notes"]:
        if not isinstance(n,dict) or n.get("section") not in DESKS[:-1] or n.get("evidence_type") not in EVIDENCE_TYPES: raise ValueError("invalid note")
        fields=("url","source","published_at","headline","observation","question")
        if any(not isinstance(n.get(k),str) or not n[k].strip() or len(n[k])>1000 for k in fields): raise ValueError("missing editorial field")
        u=canonical(n["url"],NOTE_HOSTS)
        if not u or u in seen: raise ValueError("invalid/duplicate editorial source")
        seen.add(u)
        date=dt.date.fromisoformat(n["published_at"])
        if date>now.date(): raise ValueError("future editorial source")
        if date<now.date()-dt.timedelta(days=30): continue
        out.append({**{k:n[k] for k in fields},"url":u,"section":n["section"],"evidence_type":n["evidence_type"],"status":"review_required","date_context":"weekly" if date>=now.date()-dt.timedelta(days=6) else "background"})
    return out

def decorate(a, origin):
    return {**a,"section":classify(a["title"],a["source"],a["topic"]),"status":"review_required","origin":origin,"evidence_hint":signal(a["title"],a["source"])}

def select(rows, max_stories=10):
    """Round-robin desks, cap each publisher at two. No invented stories to fill empty desks."""
    queues={d:collections.deque(r for r in rows if r["section"]==d) for d in DESKS[:-1]}
    chosen=[];counts=collections.Counter();seen=set()
    while any(queues.values()) and len(chosen)<max_stories:
        for d,q in queues.items():
            while q and len(chosen)<max_stories:
                row=q.popleft()
                if row["url"] in seen or counts[row["source"]]>=2: continue
                chosen.append(row);seen.add(row["url"]);counts[row["source"]]+=1;break
    return chosen

def build(approved,candidate,notes,now):
    daily=feed_records(candidate,now,14)
    reviewed=feed_records(approved,now,7)
    approved_ids={r["url"] for r in feed_records(approved,now,14)}
    new=[decorate(a,"candidate_only") for a in daily if a["url"] not in approved_ids]
    weekly=select([decorate(a,"committed_feed") for a in reviewed])
    editor_notes=note_records(notes,now)
    desks={d:{"question":PROMPTS[d],"candidate_count":sum(r["section"]==d for r in new),"weekly_count":sum(r["section"]==d for r in weekly),"editor_note_count":sum(r["section"]==d for r in editor_notes)} for d in DESKS}
    # Source review is separate from newsletter approval and candidate ingestion.
    return {"schema":1,"status":"review_required" if weekly else "hold_no_reviewed_headlines","date_pacific":now.astimezone(ZoneInfo("America/Los_Angeles")).date().isoformat(),
            "approved_feed_sha256":digest(approved),"candidate_feed_sha256":digest(candidate) if candidate and candidate.exists() else None,"notes_sha256":digest(notes) if notes and notes.exists() else None,
            "new_candidate_count":len(new),"weekly_count":len(weekly),"editor_note_count":len(editor_notes),"desks":desks,"daily_candidates":new,"weekly_reviewed_headlines":weekly,"manual_editor_notes":editor_notes,
            "approval":{"editorial_approved":False,"newsletter_approved":False,"social_approved":False,"send":False,"posted":False},"warnings":["Feed metadata is not independently verified operational evidence.","Manual notes remain review-only; they do not enter the public feed or automated newsletter.","No personal quote or opinion is attributed to the president."]}

def render(packet):
    lines=["# LV Robotics Editorial Desk — REVIEW REQUIRED", "", "Pacific date: "+packet["date_pacific"], "", "No publication or sending. Open original links before approving.", "", "## Weekly evidence from the committed news feed"]
    for desk in DESKS:
        lines.extend(["","### "+desk,packet["desks"][desk]["question"]])
        records=[r for r in packet["weekly_reviewed_headlines"] if r["section"]==desk]
        if not records: lines.append("No eligible reviewed headline; leave open for the editor.")
        for r in records:lines.extend(["- "+r["title"]+" — "+r["source"]+" ("+r["published_at"][:10]+")", "  "+r["url"],"  Evidence check: "+r["evidence_hint"]])
    lines.extend(["","## Manually researched editorial notes — not approved"])
    for n in packet["manual_editor_notes"]:
        lines.extend(["",f"### {n['headline']} — {n['source']} ({n['date_context']})",n["url"],"Evidence type: "+n["evidence_type"],"Proposed observation: "+n["observation"],"Question: "+n["question"]])
    lines.extend(["","## Release gate","- Verify source/date, claimed results, and case status.","- Editor to select and approve original observations and the President's Perspective.","- Independently approve Resend recipient reconciliation, sender/address, unsubscribe and social drafts.","- No auto-send or auto-post.",""])
    return "\n".join(lines)

def draft_packet(packet):
    fresh=[n for n in packet["manual_editor_notes"] if n["date_context"]=="weekly"]
    lines=["# LV Robotics Weekly Brief — EDITORIAL REVIEW DRAFT","","Pacific date: "+packet["date_pacific"],"",
           "Proposed analysis, not approved for publication. Verify each cited source and approve the editorial voice.",""]
    if not fresh: lines.append("HOLD: no current manual editorial analysis. Do not send.")
    for n in fresh:
        lines.extend(["## "+n["headline"],n["observation"],"What to watch: "+n["question"],"Source: "+n["source"]+" — "+n["url"],""])
    lines.extend(["## Background (not new this week)"]+[f"- {n['headline']} — {n['url']}" for n in packet["manual_editor_notes"] if n["date_context"]=="background"])
    lines.extend(["","## The President's Perspective","[Bob to approve or add original commentary. No attributed quotation.]","","Sender, mailing address, subscriber reconciliation and unsubscribe require separate review."])
    social={"status":"review_required" if fresh else "hold_no_editor_notes","send":False,"posted":False,"linkedin":None,"x":[]}
    if fresh:
        n=fresh[0]
        social["linkedin"]="DRAFT — REVIEW REQUIRED\n\n"+n["headline"]+"\n\n"+n["observation"]+"\n\n"+n["question"]+"\n\nSource: "+n["url"]
        for n in fresh[:3]:
            prefix="LV Robotics | "+n["headline"]
            social["x"].append(prefix[:200].rstrip()+" "+n["url"])
    return "\n".join(lines)+"\n",social

def main():
    p=argparse.ArgumentParser();p.add_argument("--approved",type=Path,default=Path("news/feed.json"));p.add_argument("--candidate",type=Path);p.add_argument("--notes",type=Path,default=Path("editorial/source-notes.json"));p.add_argument("--output",type=Path,required=True)
    a=p.parse_args()
    root=Path(__file__).resolve().parents[1]
    output=a.output.resolve()
    # The website is served from these directories; never place a review packet there.
    if output==root or any(output.is_relative_to(root/d) for d in ("news","images","css","js","research")): p.error("review output must be outside public directories")
    packet=build(a.approved,a.candidate,a.notes,dt.datetime.now(dt.timezone.utc))
    output.mkdir(parents=True,exist_ok=True)
    (output/"editorial-desk.json").write_text(json.dumps(packet,ensure_ascii=False,indent=2)+"\n")
    (output/"editorial-desk.md").write_text(render(packet))
    weekly,social=draft_packet(packet)
    (output/"editorial-weekly-draft.md").write_text(weekly)
    (output/"editorial-social-drafts.json").write_text(json.dumps(social,ensure_ascii=False,indent=2)+"\n")
    print(f"Editorial desk: {packet['new_candidate_count']} candidate headlines, {packet['weekly_count']} reviewed headlines, {packet['editor_note_count']} review-only manual notes.")
if __name__=="__main__": main()
