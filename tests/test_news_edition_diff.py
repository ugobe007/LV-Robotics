import json
import tempfile
import unittest
from pathlib import Path
import importlib.util

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("diff",ROOT/"scripts/news_edition_diff.py")
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class Tests(unittest.TestCase):
    def test_metadata_only_not_new(self):
        with tempfile.TemporaryDirectory() as d:
            a,b=Path(d)/"a.json",Path(d)/"b.json"
            a.write_text(json.dumps({"generated_at":"yesterday","articles":[{"url":"https://example.com/story","title":"Robot demo"}]}))
            b.write_text(json.dumps({"generated_at":"today","articles":[{"url":"https://example.com/story","title":"Robot-demo"}]}))
            self.assertEqual(m.main([a,b]),2)
            b.write_text(json.dumps({"articles":[{"url":"https://example.com/new"}]}))
            self.assertEqual(m.main([a,b]),0)
            b.write_text('{"articles":[{}]}')
            self.assertEqual(m.main([a,b]),1)
    def test_repo_writes_opt_in(self):
        workflow=(ROOT/".github/workflows/news-refresh.yml").read_text()
        self.assertIn("vars.LV_NEWS_AUTO_PR_ENABLED == 'true'",workflow)
        self.assertIn("name: daily-news-review",workflow)
        self.assertIn("news_edition_diff.py news/feed.json news-preview/feed.json",workflow)
if __name__=="__main__":unittest.main()
