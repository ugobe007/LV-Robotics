import unittest
import importlib.util
import base64
import json
import io
from pathlib import Path
from urllib.error import HTTPError

spec = importlib.util.spec_from_file_location("preview",Path(__file__).resolve().parents[1]/"scripts/meetup_preview.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
def jwt(role="anon",ref=mod.PROJECT):
    return "e30."+base64.urlsafe_b64encode(json.dumps({"role":role,"ref":ref}).encode()).decode().rstrip("=")+".fixture"
env={"MEETUP_SYNC_TOKEN":"a"*64,"MEETUP_GATEWAY_ANON_JWT":jwt()}
good={"ok":True,"mode":"preview","feed":0,"eligible":0,"inserted":0,"unchanged":0,"review":[]}
class Response(io.BytesIO):
    status=200
class Opener:
    def __init__(self, body=good):
        self.body=body
        self.calls=[]
    def open(self,req,timeout):
        self.calls.append(req)
        return Response(json.dumps(self.body).encode())
class PreviewTests(unittest.TestCase):
    def test_fixed_preview_and_empty_result(self):
        op=Opener()
        self.assertEqual(mod.preview(env,op),good)
        self.assertEqual(op.calls[0].get_method(),"POST")
        self.assertEqual(op.calls[0].full_url,mod.URL)
        self.assertTrue(mod.URL.endswith("?mode=preview"))
    def test_wrong_keys_no_request(self):
        for bad in [{},dict(env,MEETUP_GATEWAY_ANON_JWT=jwt("service_role")),dict(env,MEETUP_GATEWAY_ANON_JWT=jwt(ref="wrong"))]:
            op=Opener()
            with self.assertRaises(ValueError): mod.preview(bad,op)
            self.assertEqual(op.calls,[])
    def test_apply_or_insert_response_rejected(self):
        for bad in [dict(good,mode="apply"),dict(good,inserted=1),dict(good,ok=False),dict(good,review=[{"id":"secret","reason":"cancelled"}])]:
            with self.assertRaises(ValueError): mod.preview(env,Opener(bad))
    def test_safe_review_only(self):
        r=mod.preview(env,Opener(dict(good,review=[{"id":"123","reason":"cancelled","secret":"DO NOT PRINT"}])))
        self.assertEqual(r["review"],[{"id":"123","reason":"cancelled"}])
    def test_no_redirect(self):
        self.assertIsNone(mod.NoRedirect().redirect_request(None,None,302,"",{},"https://other.test"))
if __name__=="__main__": unittest.main()
