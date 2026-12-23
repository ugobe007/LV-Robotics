import datetime as dt
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from newsletter_bridge import reconcile, PROJECT, SEGMENT

class BridgeTest(unittest.TestCase):
    def setUp(self):
        self.now = dt.datetime.now(dt.timezone.utc)
        stamp = self.now.isoformat()
        self.consent = dict(project=PROJECT, generated_at=stamp, emails=["new@example.org","EXIST@example.org","no@example.org","keep@example.org","NEW@example.org"])
        self.audience = dict(segment_id=SEGMENT, segment_name="LV Robotics Newsletter", generated_at=stamp, complete=True, contacts=[
            dict(email="exist@example.org", unsubscribed=False, in_segment=False),
            dict(email="no@example.org", unsubscribed=True, in_segment=True),
            dict(email="keep@example.org", unsubscribed=False, in_segment=True),
            dict(email="withdrawn@example.org", unsubscribed=False, in_segment=True),
            dict(email="unrelated@example.org", unsubscribed=False, in_segment=False)])
    def test_reconcile(self):
        self.assertEqual(reconcile(self.consent,self.audience,self.now), {
            "create":["new@example.org"],"add_existing":["exist@example.org"],"remove_from_segment":["no@example.org","withdrawn@example.org"],"suppressed":["no@example.org"],"keep":["keep@example.org"]})
    def test_wrong_target(self):
        self.assertEqual(SEGMENT, "defb6ebf-adc3-4b02-92f7-342e6ea17ff7")
        self.audience["segment_id"]="07598b82-401b-4e53-896b-07f132a3e32f"
        with self.assertRaises(ValueError): reconcile(self.consent,self.audience,self.now)
    def test_incomplete(self):
        self.audience["complete"]=False
        with self.assertRaises(ValueError): reconcile(self.consent,self.audience,self.now)
    def test_duplicate_contact(self):
        self.audience["contacts"] += self.audience["contacts"][:1]
        with self.assertRaises(ValueError): reconcile(self.consent,self.audience,self.now)
    def test_stale(self):
        self.consent["generated_at"]=(self.now-dt.timedelta(hours=1)).isoformat()
        with self.assertRaises(ValueError): reconcile(self.consent,self.audience,self.now)
    def test_empty(self):
        self.consent["emails"]=[]
        plan=reconcile(self.consent,self.audience,self.now)
        self.assertEqual(plan["remove_from_segment"],["keep@example.org","no@example.org","withdrawn@example.org"])
        self.assertFalse(plan["create"])
if __name__=="__main__": unittest.main()
