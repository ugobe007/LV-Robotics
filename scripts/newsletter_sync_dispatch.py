"""Fixed endpoint, aggregate responses only, no retries or subscriber identities."""
import json, os, sys, urllib.request
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args): return None
def main():
    mode=os.environ.get("NEWSLETTER_MODE","preview")
    if mode not in ("preview","apply"): return 1
    try:
        req=urllib.request.Request("https://ubanpswucfkdvixityoe.supabase.co/functions/v1/newsletter-sync",data=b"",method="POST",headers={"Authorization":"Bearer "+os.environ["NEWSLETTER_GATEWAY_JWT"],"x-newsletter-sync-token":os.environ["NEWSLETTER_TOKEN"],"x-newsletter-sync-mode":mode})
        with urllib.request.build_opener(NoRedirect()).open(req,timeout=110) as r:
            result=json.loads(r.read(4096))
        if result.get("ok") is not True or result.get("mode")!=mode: return 1
        counts=result["counts"]; keys=("create","add","remove","keep","suppressed")
        if set(counts)!=set(keys) or any(type(counts[k]) is not int or counts[k]<0 for k in keys): return 1
        print(json.dumps({"mode":mode,"counts":{k:counts[k] for k in keys}}))
        return 0 if mode=="preview" or not any(counts[k] for k in ("create","add","remove")) else 1
    except Exception:
        print("Newsletter sync incomplete; inspect configuration and reconcile before broadcast.",file=sys.stderr)
        return 1
if __name__=="__main__": sys.exit(main())
