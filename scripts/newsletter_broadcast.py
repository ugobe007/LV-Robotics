#!/usr/bin/env python3
"""Render an editorial issue and optionally send ONE owner test, never a broadcast."""
import argparse
import datetime as dt
import getpass
import hashlib
import html
import json
import os
from pathlib import Path
import re
import sys
import urllib.error
import urllib.request

from prepare_editorial_release import validate

OWNER = "bob@lvrobotics.org"
SENDER = "LV Robotics <newsletter@readyforrobots.com>"
ENDPOINT = "https://api.resend.com/emails"
UNSUBSCRIBE = "{{{RESEND_UNSUBSCRIBE_URL}}}"
MAX_INPUT = 65000
ARCHIVE = "https://www.lvrobotics.org/news/briefs/"
REGISTER = "https://www.ces.tech/reginfo"
HOME = Path.home()
REPO = Path(__file__).resolve().parents[1]

def load(path):
    if path.stat().st_size > MAX_INPUT:
        raise ValueError("issue packet too large")
    data = json.loads(path.read_text(encoding="utf-8"))
    if type(data.get("approved")) is not bool:
        raise ValueError("approval flag required")
    if any(c in data.get("title","") for c in ("\r","\n","\t")):
        raise ValueError("issue title must be a single line")
    # Reuse the strict release schema, without granting editorial approval to a preview.
    validate({**data, "approved": True})
    if not data["approved"] and data["perspective"].strip():
        raise ValueError("unapproved president commentary cannot enter preview")
    # Even in a test, disallow native template expansion in editorial input.
    def scan(x):
        if isinstance(x, str) and ("{{" in x or "}}" in x):
            raise ValueError("template syntax in issue text")
        if isinstance(x, dict):
            for v in x.values(): scan(v)
        if isinstance(x, list):
            for v in x: scan(v)
    scan(data)
    return data

def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",",":")).encode()).hexdigest()

def escape(s):
    return html.escape(s, quote=True)

def paras(s):
    return escape(s).replace("\n", "<br>")

def subject(issue, marketing=False):
    return ("" if marketing else "[TEST / REVIEW] ") + "LV Robotics Weekly Brief | " + issue["title"]

def render(issue, marketing=False, mailing_address=None):
    if marketing:
        if not issue["approved"]:
            raise ValueError("marketing draft requires an approved release")
        if not isinstance(mailing_address,str) or not (12 <= len(mailing_address.strip()) <= 300) or "{{" in mailing_address or "}}" in mailing_address or any(ord(c)<32 for c in mailing_address) or re.search(r"(placeholder|insert|actual organization mailing address)",mailing_address,re.I):
            raise ValueError("enter a valid organization mailing address")
    else:
        mailing_address = None
    featured = [n for n in issue["stories"] if n["url"] == issue["feature"]]
    stories = featured + [n for n in issue["stories"] if n["url"] != issue["feature"]]
    body = []
    for i,n in enumerate(stories):
        category = n["section"] + (" • Background" if n["background"] else "")
        bg = "#eaf4ef" if i == 0 else "#ffffff"
        body.append(f'''<tr><td style="padding:26px 30px;background:{bg};border-bottom:1px solid #dce6df">
<p style="margin:0 0 8px;color:#176144;font-size:12px;letter-spacing:1px;font-weight:700;text-transform:uppercase">{escape(category)}</p>
<h2 style="font-size:24px;line-height:1.2;color:#132539;margin:0 0 10px">{escape(n["title"])}</h2>
<p style="font-size:12px;line-height:1.45;color:#70511a;margin:0 0 12px">{escape(n["evidence"])}</p>
<p style="font-size:16px;line-height:1.6;color:#263a42;margin:0 0 16px">{paras(n["analysis"])}</p>
<a href="{escape(n["url"])}" style="color:#146044;font-weight:bold;font-size:14px;text-decoration:underline">Original source: {escape(n["source"])} · {escape(n["date"])}</a>
</td></tr>''')
    if issue["perspective"].strip():
        body.append(f'<tr><td style="padding:26px 30px;background:#f4f6f5"><h2 style="color:#132539">The President’s Perspective</h2><p style="font-size:16px;line-height:1.6">{paras(issue["perspective"])}</p></td></tr>')
    banner = "" if marketing else '<tr><td style="padding:11px 30px;background:#fbe7ac;color:#533b08;font-size:13px;font-weight:bold">INTERNAL TEST / EDITORIAL REVIEW — not a subscriber broadcast</td></tr>'
    footer = (f'<p>LV Robotics · {escape(mailing_address)}</p><p>You opted in to LV Robotics updates. <a style="color:#146044" href="{UNSUBSCRIBE}">Unsubscribe</a></p>' if marketing else '<p>Internal review copy for the designated test inbox. No subscriber list is used. The final Broadcast must include the organization mailing address and the provider’s native unsubscribe link.</p>')
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{escape(subject(issue,marketing))}</title></head>
<body style="margin:0;background:#e8eeec;font-family:Arial,Helvetica,sans-serif;color:#263a42"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e8eeec"><tr><td align="center" style="padding:20px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#fff;border:1px solid #dce6df">
{banner}<tr><td style="background:#0b1828;color:#ffffff;padding:32px 30px">
<p style="margin:0 0 10px;font-size:14px;font-weight:bold;letter-spacing:2px;color:#99ebae">LV ROBOTICS · LAS VEGAS</p>
<h1 style="font-size:33px;line-height:1.1;margin:0">The Weekly Brief</h1>
<p style="margin:15px 0 0;color:#d8e7df;font-size:14px">Physical AI / Research / Industry / Community</p>
</td></tr><tr><td style="padding:26px 30px"><p style="font-size:13px;color:#176144;font-weight:700;margin:0 0 8px">{escape(issue["date"])} · Editorial edition</p>
<h2 style="font-size:28px;line-height:1.25;color:#0b1828;margin:0 0 12px">{escape(issue["title"])}</h2><p style="margin:0;font-size:15px;line-height:1.5">What the evidence says, why it matters, and what robotics builders should ask next.</p></td></tr>
{"".join(body)}
<tr><td style="padding:28px 30px;background:#0b1828;color:#ffffff"><h2 style="font-size:22px;margin:0 0 10px">Connect with the Las Vegas robotics community</h2><p style="line-height:1.6">Explore published editions and original-source analysis from LV Robotics.</p><a href="{ARCHIVE}" style="display:inline-block;padding:12px 18px;background:#99ebae;color:#10251a;text-decoration:none;font-weight:bold">Explore the Weekly Brief archive</a></td></tr>
<tr><td style="padding:20px 30px;background:#eaf0ed;color:#41554c;font-size:13px;line-height:1.5">{footer}</td></tr></table>
</td></tr></table></body></html>'''

def plain(issue):
    parts=["INTERNAL TEST / EDITORIAL REVIEW — not a subscriber broadcast",issue["title"],issue["date"]]
    for n in issue["stories"]:
        parts.extend([n["title"],n["section"] + (" | Background" if n["background"] else ""),n["evidence"],n["analysis"],n["source"]+" | "+n["url"]])
    if issue["perspective"].strip():
        parts.extend(["The President’s Perspective",issue["perspective"]])
    parts.extend(["Published editions: "+ARCHIVE,"Internal test only. No subscriber list used."])
    return "\n\n".join(parts)

def payload(issue):
    return {"from": SENDER, "to":[OWNER], "subject":subject(issue), "html":render(issue), "text":plain(issue)}

def private_new(path, content):
    path=path.resolve()
    if path.is_relative_to(REPO):
        raise ValueError("private output must be outside the repository")
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,"w",encoding="utf-8") as f:
        f.write(content)

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def send_one(issue, expected, prompt=input, secret=getpass.getpass, opener=None, home=None):
    data=payload(issue)
    fingerprint=digest(data)
    if expected != fingerprint:
        raise ValueError("preview fingerprint changed; render and review the exact payload first")
    # No other address or sender is accepted, and there is no batch/segment/Broadcast endpoint.
    if prompt(f"Type SEND TEST TO {OWNER} to authorize one test: ").strip()!=f"SEND TEST TO {OWNER}":
        raise ValueError("test not authorized")
    key=secret("Dedicated ReadyForRobots sending-only Resend key (hidden): ").strip()
    if not re.fullmatch(r"re_[A-Za-z0-9_-]+",key):
        raise ValueError("invalid key format")
    # Local durable lock before any network call, even ambiguous failures. No automatic retry.
    root=(home or HOME)/".lv-robotics-test-receipts"
    root.mkdir(mode=0o700,exist_ok=True)
    intent=root/(fingerprint+".json")
    private_new(intent,json.dumps({"state":"attempted_do_not_retry","sha256":fingerprint,"utc":dt.datetime.now(dt.timezone.utc).isoformat()}))
    request=urllib.request.Request(ENDPOINT,data=json.dumps(data,ensure_ascii=False).encode(),method="POST",headers={"Authorization":"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"lv-test-"+fingerprint,"User-Agent":"LV-Robotics-owner-test/1"})
    if opener is None:
        opener=urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(request,timeout=20) as response:
            result=json.loads(response.read(16384))
        email_id=result.get("id")
        if not isinstance(email_id,str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,128}",email_id):
            raise ValueError("unexpected response")
        # Receipt is separate, never remove or replace attempted marker.
        private_new(root/(fingerprint+".accepted.json"),json.dumps({"state":"api_accepted_not_delivery_proof","email_id":email_id,"sha256":fingerprint}))
        return email_id
    except Exception:
        raise RuntimeError("test request outcome not verified; inspect Resend Emails/dashboard before any retry. Local attempt marker retained.") from None

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("issue",type=Path)
    ap.add_argument("--preview",type=Path,help="write new private HTML file (internal test)")
    ap.add_argument("--marketing-draft",type=Path,help="write new private approved Broadcast HTML; no delivery")
    ap.add_argument("--mailing-address",help="organization mailing address, required for marketing draft")
    ap.add_argument("--send-test",action="store_true",help="interactive one-recipient owner test; never a subscriber broadcast")
    ap.add_argument("--confirm-sha",help="exact test payload fingerprint from offline preview")
    a=ap.parse_args()
    try:
        issue=load(a.issue)
        fingerprint=digest(payload(issue))
        if a.send_test:
            if a.preview or a.marketing_draft or not sys.stdin.isatty():
                raise ValueError("test send requires a separate interactive terminal invocation")
            email_id=send_one(issue,a.confirm_sha)
            print("API accepted test email. Delivery not yet verified. Resend email ID:",email_id)
            return 0
        if a.preview:private_new(a.preview,render(issue))
        if a.marketing_draft:private_new(a.marketing_draft,render(issue,True,a.mailing_address))
        print(json.dumps({"mode":"offline_preview","edition":issue["title"],"stories":len(issue["stories"]),"editorial_approved":issue["approved"],"test_recipient":OWNER,"test_sender":SENDER,"test_payload_sha256":fingerprint,"sent":False,"broadcast":False},indent=2))
        return 0
    except (ValueError,TypeError,KeyError,OSError,RuntimeError,AttributeError) as exc:
        # No raw request, provider response, subscriber data or key in logs.
        print("Stopped:",str(exc) if isinstance(exc,(ValueError,RuntimeError)) else "invalid input or output already exists",file=sys.stderr)
        return 1

if __name__=="__main__":sys.exit(main())
