"""Phase II live read-only preview. No write, enrollment or send API exists here."""
import argparse
import getpass
import json
import re
import sys
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler
from community_bridge import preview, PROJECT, MAX_BYTES

SEGMENT = "defb6ebf-adc3-4b02-92f7-342e6ea17ff7"
NAME = "LV Robotics Newsletter"
# No PII in the submitted query. The private replies remain local in memory.
QUERY = """SELECT current_user AS role,
 current_setting('transaction_read_only') AS read_only,
 (SELECT coalesce(jsonb_agg(DISTINCT lower(btrim(email))), '[]'::jsonb)
  FROM auth.users WHERE email IS NOT NULL AND btrim(email) <> '') AS account_emails,
 (SELECT coalesce(jsonb_agg(DISTINCT p.email_at_consent), '[]'::jsonb)
  FROM public.newsletter_preferences p JOIN auth.users u ON u.id=p.user_id
  WHERE p.subscribed AND p.consent_version='lv-newsletter-v1'
  AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
  AND NOT coalesce(u.is_anonymous,false)
  AND (u.banned_until IS NULL OR u.banned_until<=now())
  AND lower(btrim(u.email))=p.email_at_consent) AS website_opt_ins,
 (SELECT coalesce(jsonb_agg(DISTINCT email_at_consent),'[]'::jsonb)
  FROM public.newsletter_preferences WHERE NOT subscribed) AS website_opt_outs"""

def require(ok):
    if not ok:
        raise ValueError("incomplete or inconsistent snapshot")

def address(value):
    require(isinstance(value, str) and len(value)<=254 and re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value))
    return value.lower()

def address_set(values):
    require(isinstance(values,list))
    result={address(v) for v in values}
    require(len(result)==len(values))
    return result

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        raise ValueError("redirect refused")

def request_json(url,key,body=None):
    req=Request(url,headers={"Authorization":"Bearer "+key,"Content-Type":"application/json","User-Agent":"LV-Robotics-Community-Bridge/2"},
        data=None if body is None else json.dumps(body).encode(),method="GET" if body is None else "POST")
    with build_opener(NoRedirect()).open(req,timeout=15) as response:
        data=response.read(MAX_BYTES+1)
    require(len(data)<=MAX_BYTES)
    return json.loads(data)

def database(token):
    rows=request_json("https://api.supabase.com/v1/projects/"+PROJECT+"/database/query/read-only",token,{"query":QUERY})
    require(isinstance(rows,list) and len(rows)==1)
    result=rows[0]
    require(result["role"]=="supabase_read_only_user" and result["read_only"]=="on")
    return result

def pages(get,path):
    result,seen,after=[],set(),None
    for _ in range(100):
        params={"limit":100}
        if after: params["after"]=after
        page=get(path+"?"+urlencode(params))
        require(page["object"]=="list" and isinstance(page["data"],list) and type(page["has_more"]) is bool)
        for row in page["data"]:
            key=row["id"]
            require(isinstance(key,str) and re.fullmatch(r"[0-9a-fA-F-]{36}",key) and key not in seen)
            seen.add(key)
            result.append(row)
        if not page["has_more"]: return result
        require(bool(page["data"]))
        after=page["data"][-1]["id"]
    raise ValueError("pagination limit")

def provider(get):
    segment=get("/segments/"+SEGMENT)
    require(segment["id"]==SEGMENT and segment["name"]==NAME)
    contacts={}
    for row in pages(get,"/contacts"):
        e=address(row["email"])
        require(e not in contacts and type(row["unsubscribed"]) is bool)
        contacts[e]=(row["id"],row["unsubscribed"])
    members=set()
    for row in pages(get,"/segments/"+SEGMENT+"/contacts"):
        e=address(row["email"])
        require(type(row["unsubscribed"]) is bool and e not in members and contacts.get(e)==(row["id"],row["unsubscribed"]))
        members.add(e)
    suppressed={address(row["email"]) for row in pages(get,"/suppressions")}
    return contacts,members,suppressed

def plan(roster, db, audience):
    meetup={address(e) for e in roster.values() if e is not None}
    accounts=address_set(db["account_emails"])
    opted=address_set(db["website_opt_ins"])
    declined=address_set(db["website_opt_outs"])
    require(opted <= accounts and not opted & declined)
    contacts,segment,suppressed=audience
    provider_block=suppressed | {e for e,(_,unsubscribed) in contacts.items() if unsubscribed}
    # For imported addresses, website accounts without current explicit consent
    # are held, including unconfirmed accounts. Explicit opt-outs win.
    website_hold=(meetup & accounts)-opted
    externally_eligible=meetup-website_hold-declined-provider_block
    desired=(externally_eligible | opted)-declined-provider_block
    return {"mode":"read_only_candidate_preview","project":PROJECT,"segment_id":SEGMENT,
        "meetup_members":len(roster),"meetup_addresses":len(meetup),"without_email":len(roster)-len(meetup),
        "website_opt_ins":len(opted),"overlap_with_website_opt_ins":len(meetup & opted),
        "meetup_held_by_website":len(meetup & (website_hold | declined)),
        "meetup_held_by_provider":len(meetup & provider_block),
        "meetup_candidate_count":len(externally_eligible),"potential_combined_recipients":len(desired),
        "current_segment_contacts":len(segment),"candidate_create":len(desired-contacts.keys()),
        "candidate_add_existing":len((desired & contacts.keys())-segment),
        "candidate_keep":len(desired & segment),"candidate_remove":len(segment-desired),
        "database_writes":0,"resend_writes":0,"emails_sent":0,
        "activation_ready":False}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("csv",type=Path)
    p.add_argument("--confirm-sha",required=True,help="SHA-256 of the owner-reviewed export")
    args=p.parse_args()
    stage="roster validation"
    try:
        path=args.csv.resolve()
        require(not path.is_relative_to(Path(__file__).resolve().parents[1]) and path.stat().st_size<=MAX_BYTES)
        roster,summary=preview(path.read_bytes())
        require(summary["sha256"]==args.confirm_sha and (summary["members"],summary["unique_email_addresses"])==(698,379))
        # Do not use a different project or sending-only credential.
        stage="Supabase read-only snapshot"
        token=getpass.getpass("Supabase project-scoped database-read access token (hidden): ")
        require(bool(token.strip()))
        db=database(token.strip())
        stage="Resend snapshot"
        key=getpass.getpass("Existing LV Robotics Resend CONTACT key (hidden): ")
        require(key.startswith("re_"))
        def get(path):
            time.sleep(0.55)
            return request_json("https://api.resend.com"+path,key)
        audience=provider(get)
        # Verify a second complete provider read; abort on drift.
        require(audience==provider(get))
        stage="Supabase consistency recheck"
        require(db==database(token.strip()))
        del token
        stage="candidate comparison"
        print(json.dumps(plan(roster,db,audience),indent=2))
    except (OSError,ValueError,KeyError,TypeError,AttributeError,EOFError):
        print("STOP: "+stage+" failed. No writes or sends attempted.",file=sys.stderr)
        return 1
    return 0

if __name__=="__main__":
    sys.exit(main())
