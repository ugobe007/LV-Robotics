import importlib.util
from pathlib import Path
import unittest
import json

spec=importlib.util.spec_from_file_location("verify_release",Path("scripts/verify_release.py"))
release=importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)
SHA="a"*40

def fixture(marker=None, cache="no-cache", missing=None):
    def read(origin,path):
        if path=="/release.json":
            body={"schema":1,"application":"lv-robotics","commit":SHA} if marker is None else marker
            return json.dumps(body).encode(),{"Content-Type":"application/json","Cache-Control":cache}
        return (b"incorrect fallback" if path==missing else release.ROUTES[path].encode()),{"Content-Type":"text/html"}
    return read

class ReleaseTests(unittest.TestCase):
    def test_expected_commit(self):
        self.assertTrue(release.verify("http://test",SHA,fixture()))
    def test_wrong_commit(self):
        with self.assertRaises(ValueError): release.verify("http://test",SHA,fixture({"schema":1,"application":"lv-robotics","commit":"b"*40}))
    def test_cache(self):
        with self.assertRaises(ValueError): release.verify("http://test",SHA,fixture(cache="public, max-age=3600"))
    def test_route_missing(self):
        with self.assertRaises(ValueError): release.verify("http://test",SHA,fixture(missing="/members.html"))
    def test_wrong_mime(self):
        with self.assertRaises(ValueError): release.verify("http://test",SHA,lambda *_:(b"{}",{"Content-Type":"text/html"}))
if __name__=="__main__": unittest.main()
