import sys,json,tempfile,unittest,datetime as dt
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import editorial_engine as e
import refresh_robotics_news as r
NOW=dt.datetime(2026,12,22,20,tzinfo=dt.timezone.utc)
def article(title,url,source="IEEE Spectrum",date="2026-12-21T12:00:00Z"):
    return dict(title=title,url=url,source=source,published_at=date)
class EditorialTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name)
    def tearDown(self):self.tmp.cleanup()
    def feed(self,name,rows):
        p=self.root/name;p.write_text(json.dumps({"schema":1,"articles":rows}));return p
    def test_candidate_never_used_as_reviewed(self):
        a=self.feed("approved.json",[article("Humanoid pilot","https://spectrum.ieee.org/a")])
        b=self.feed("candidate.json",[article("Las Vegas robot deployment","https://spectrum.ieee.org/b")])
        p=e.build(a,b,None,NOW)
        self.assertEqual(p["weekly_count"],1);self.assertEqual(p["new_candidate_count"],1)
        self.assertNotIn("https://spectrum.ieee.org/b",[x["url"] for x in p["weekly_reviewed_headlines"]])
        self.assertFalse(p["approval"]["send"])
        self.assertEqual(p["daily_candidates"][0]["section"],"Las Vegas Robotics")
        self.assertIn("trial/demo",p["weekly_reviewed_headlines"][0]["evidence_hint"])
    def test_preprint_cap_and_classification(self):
        a=[article(f"Robot task {i}",f"https://arxiv.org/abs/2612.{i:05d}","arXiv Robotics (preprints)") for i in range(20)]
        p=e.build(self.feed("a.json",a),None,None,NOW)
        self.assertEqual(p["weekly_count"],2)
        self.assertTrue(all("preprint" in x["evidence_hint"] for x in p["weekly_reviewed_headlines"]))
    def test_broad_feed_relevance(self):
        jpl=next(x for x in r.SOURCES if x[0]=="NASA JPL")
        self.assertFalse(r.relevant("Roman coronagraph reaches key goal","https://www.jpl.nasa.gov/news/roman",jpl))
        self.assertTrue(r.relevant("Robotic arm reaches target","https://www.jpl.nasa.gov/news/robotic-arm",jpl))
    def test_empty_old_and_off_host(self):
        a=self.feed("a.json",[article("Robot","https://evil.example/a"),article("Old","https://spectrum.ieee.org/old",date="2026-11-01T00:00:00Z")])
        p=e.build(a,None,None,NOW)
        self.assertEqual(p["status"],"hold_no_reviewed_headlines")
        _,social=e.draft_packet(p);self.assertEqual(social["status"],"hold_no_editor_notes")
    def test_notes_separate_and_fresh_context(self):
        path=Path(__file__).resolve().parents[1]/"editorial/source-notes.json"
        p=e.build(self.feed("a.json",[]),None,path,NOW)
        self.assertEqual(p["editor_note_count"],5);self.assertEqual(p["weekly_count"],0)
        self.assertTrue(all(n["status"]=="review_required" for n in p["manual_editor_notes"]))
        draft,social=e.draft_packet(p);self.assertIn("Proposed analysis",draft);self.assertIn("Background",draft)
        self.assertFalse(social["posted"]);self.assertNotIn("Motional",social["linkedin"])
    def test_context_is_not_deployment(self):
        self.assertIn("not deployment",e.signal("Nexxis raises funds to expand inspection robotics","IEEE Spectrum"))
        self.assertIn("not established",e.signal("Robot firm partners with sensor company","IEEE Spectrum"))
        preprint=next(x for x in r.SOURCES if x[0]=="arXiv Robotics (preprints)")
        self.assertFalse(r.relevant("Generic streaming memory with interval dynamics","https://arxiv.org/abs/2612.12345",preprint))
        self.assertTrue(r.relevant("Robot manipulation benchmarks","https://arxiv.org/abs/2612.12345",preprint))
    def test_source_cap(self):
        rows=[dict(id=str(i),**article(f"Robot story {i}",f"https://spectrum.ieee.org/{i}")) for i in range(25)]
        self.assertEqual(len(r.dedupe(rows)),12)
if __name__=="__main__":unittest.main()
