import sys
from pathlib import Path
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import community_reconcile as r

class ReconcileTest(unittest.TestCase):
    def test_union_and_vetoes(self):
        emails=[x+"@example.invalid" for x in ("overlap","new","optout","pending","bounce","unsub","website","existing","stale")]
        a,b,c,d,e,f,g,h,i=emails
        roster={str(n):x for n,x in enumerate(emails[:6]+[h]+[None])}
        db={"account_emails":[a,c,d,g],"website_opt_ins":[a,g],"website_opt_outs":[c]}
        audience=({a:("1",False),f:("2",True),h:("3",False),i:("4",False)},{a,i},{e})
        p=r.plan(roster,db,audience)
        self.assertEqual(p["potential_combined_recipients"],4)
        self.assertEqual(p["candidate_create"],2)
        self.assertEqual(p["candidate_add_existing"],1)
        self.assertEqual(p["candidate_remove"],1)
        self.assertEqual(p["meetup_held_by_website"],2)
        self.assertEqual(p["meetup_held_by_provider"],2)
        self.assertFalse(p["activation_ready"])
        self.assertNotIn("@",str(p))
    def test_inconsistent_database(self):
        with self.assertRaises(ValueError):
            r.plan({},{"account_emails":[],"website_opt_ins":["x@example.invalid"],"website_opt_outs":[]},({},set(),set()))
    def test_pagination_refuses_repeated_rows(self):
        row={"id":"12345678-1234-1234-1234-123456789012"}
        def get(path): return {"object":"list","data":[row],"has_more":True}
        with self.assertRaises(ValueError): r.pages(get,"/contacts")
    def test_incomplete_page(self):
        with self.assertRaises(ValueError):
            r.pages(lambda path:{"object":"list","data":[],"has_more":True},"/contacts")
    def test_wrong_segment(self):
        with self.assertRaises(ValueError):
            r.provider(lambda path:{"id":r.SEGMENT,"name":"Wrong"})
if __name__=="__main__":
    unittest.main()
