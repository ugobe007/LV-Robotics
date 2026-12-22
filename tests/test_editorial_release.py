import copy,sys,tempfile,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from prepare_editorial_release import validate,prepare,issue_html
def packet():
    return dict(schema=1,type="lv-editorial-release",date="2026-12-22",title="Weekly <Brief>",stories=[dict(title="Robot pilot",url="https://example.org/story",source="Example",date="2026-12-21",section="Robots at Work",evidence="Pilot only",background=False,analysis="<script>alert(1)</script>")],feature="https://example.org/story",perspective="",approved=True)
class Release(unittest.TestCase):
    def test_approved_and_escaped(self):
        p=packet();validate(p);h=issue_html(p);self.assertIn("&lt;script&gt;",h);self.assertNotIn("<script>alert",h)
    def test_validation(self):
        for field,value in [("approved",False),("feature","https://example.org/not-selected"),("perspective",None),("date","2099-01-01"),("newsletter_recipient","secret")]:
            p=packet();p[field]=value
            with self.assertRaises(ValueError):validate(p)
        for field,value in [("url","javascript:alert(1)"),("analysis"," "),("date","2025-12-01"),("section","Other")]:
            p=packet();p["stories"][0][field]=value
            with self.assertRaises(ValueError):validate(p)
    def test_archive_and_feature_no_overwrite(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);p=packet();prepare(p,root)
            self.assertIn("2026-12-22.html#story-1",(root/"featured.json").read_text())
            self.assertIn("The First Edition",(root/"index.html").read_text())
            original=(root/"2026-12-22.html").read_bytes()
            with self.assertRaises(ValueError):prepare(p,root)
            self.assertEqual(original,(root/"2026-12-22.html").read_bytes())
            old=copy.deepcopy(p);old["date"]="2026-12-20";old["stories"][0]["date"]="2026-12-19";prepare(old,root)
            self.assertIn("2026-12-22.html#story-1",(root/"featured.json").read_text())
if __name__=="__main__":unittest.main()
