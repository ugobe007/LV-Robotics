import copy
import json
import pathlib
import sys
import tempfile
import unittest
from unittest.mock import Mock
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"scripts"))
import newsletter_broadcast as b
ROOT=pathlib.Path(__file__).resolve().parents[1]
DRAFT=ROOT/"editorial/broadcasts/ces-preview-reviewed-sources.json"

class FakeResponse:
    def __enter__(self): return self
    def __exit__(self,*args): return False
    def read(self,n): return b'{"id":"fake-test-only"}'

class Broadcast(unittest.TestCase):
    def setUp(self): self.issue=b.load(DRAFT)
    def test_review_is_not_approval(self):
        self.assertFalse(self.issue["approved"])
        self.assertIn("INTERNAL TEST",b.render(self.issue))
        self.assertNotIn(b.UNSUBSCRIBE,b.render(self.issue))
        with self.assertRaises(ValueError):b.render(self.issue,True,"Office, 100 Example Road, Las Vegas, NV")
    def test_approved_marketing_draft_requires_address_and_has_native_token(self):
        self.issue["approved"]=True
        with self.assertRaises(ValueError):b.render(self.issue,True,None)
        rendered=b.render(self.issue,True,"Office, 100 Example Road, Las Vegas, NV")
        self.assertEqual(rendered.count(b.UNSUBSCRIBE),1)
        self.assertNotIn("INTERNAL TEST",rendered)
        self.assertIn("100 Example Road",rendered)
    def test_escape_and_links(self):
        self.issue["stories"][0]["analysis"]="<img src=x onerror=alert(1)>"
        rendered=b.render(self.issue)
        self.assertIn("&lt;img",rendered);self.assertNotIn("<img",rendered)
    def test_disallow_unapproved_byline_and_template_injection(self):
        for k,v in [("perspective","Unsigned opinion"),("title","{{{RESEND_UNSUBSCRIBE_URL}}}")]:
            with tempfile.TemporaryDirectory() as d:
                p=pathlib.Path(d)/"input.json";packet=copy.deepcopy(self.issue);packet[k]=v;p.write_text(json.dumps(packet))
                with self.assertRaises(ValueError):b.load(p)
    def test_payload_has_one_fixed_recipient_and_no_marketing_fields(self):
        p=b.payload(self.issue)
        self.assertEqual(p["to"],["bob@lvrobotics.org"])
        self.assertEqual(p["from"],"LV Robotics <newsletter@readyforrobots.com>")
        self.assertEqual(set(p),{"from","to","subject","html","text"})
        self.assertIn("[TEST / REVIEW]",p["subject"])
    def test_stale_fingerprint_or_confirmation_denies_before_secret_or_network(self):
        opener=Mock(); secret=Mock(return_value="re_fixture")
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(ValueError):b.send_one(self.issue,"wrong",lambda _: "SEND TEST TO "+b.OWNER,secret,opener,pathlib.Path(d))
            with self.assertRaises(ValueError):b.send_one(self.issue,b.digest(b.payload(self.issue)),lambda _: "NO",secret,opener,pathlib.Path(d))
        opener.open.assert_not_called();secret.assert_not_called()
    def test_one_test_only_and_receipt(self):
        opener=Mock();opener.open.return_value=FakeResponse()
        expected=b.digest(b.payload(self.issue))
        with tempfile.TemporaryDirectory() as d:
            home=pathlib.Path(d)
            args=(self.issue,expected,lambda _: "SEND TEST TO "+b.OWNER,lambda _: "re_fixture",opener,home)
            self.assertEqual(b.send_one(*args),"fake-test-only")
            with self.assertRaises(FileExistsError):b.send_one(*args)
            opener.open.assert_called_once()
            req=opener.open.call_args.args[0]
            self.assertEqual(req.full_url,b.ENDPOINT)
            self.assertEqual(json.loads(req.data)["to"],[b.OWNER])
            self.assertTrue(req.get_header("Idempotency-key").startswith("lv-test-"))
            self.assertTrue((home/".lv-robotics-test-receipts"/(expected+".accepted.json")).exists())
    def test_ambiguous_response_blocks_repeat(self):
        opener=Mock();opener.open.side_effect=TimeoutError()
        expected=b.digest(b.payload(self.issue))
        with tempfile.TemporaryDirectory() as d:
            args=(self.issue,expected,lambda _: "SEND TEST TO "+b.OWNER,lambda _: "re_fixture",opener,pathlib.Path(d))
            with self.assertRaises(RuntimeError):b.send_one(*args)
            with self.assertRaises(FileExistsError):b.send_one(*args)
            opener.open.assert_called_once()
    def test_private_preview_never_overwrites(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)/"preview.html";b.private_new(p,"first")
            with self.assertRaises(FileExistsError):b.private_new(p,"second")
            self.assertEqual(p.read_text(),"first")
if __name__=="__main__":unittest.main()
