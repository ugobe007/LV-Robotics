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

import os
import subprocess
import tempfile

SCRIPT=Path("scripts/release_site.sh").resolve()
class ReleaseScriptTests(unittest.TestCase):
    """Runs the real script with a local remote and stand-ins for curl and flyctl."""
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name);self.repo=self.root/"repo";self.repo.mkdir();self.bin=self.root/"bin";self.bin.mkdir()
        self.env={**os.environ,"GIT_CONFIG_GLOBAL":"/dev/null","GIT_CONFIG_NOSYSTEM":"1"}
        self.real=subprocess.check_output(["which","git"],text=True).strip()
        self.git("init","-q","-b","main");self.git("config","user.name","Test");self.git("config","user.email","test@example.invalid")
        (self.repo/"fly.toml").write_text("app = 'lv-robotics'\n");(self.repo/"Dockerfile").write_text("ARG LV_RELEASE_SHA=unknown\n")
        (self.repo/"scripts").mkdir();(self.repo/"scripts/verify_release.py").write_text("print('verified')\n")
        self.live=self.commit("live")
        self.git("switch","-q","-c","release/photos");self.release=self.commit("photos")
        self.git("switch","-q","-c","feature/x");self.feature=self.commit("feature")
        self.git("switch","-q","main");self.main=self.commit("other")
        self.git("clone","-q","--bare",str(self.repo),str(self.root/"remote.git"))
        self.git("remote","add","origin","https://github.com/ugobe007/LV-Robotics")
        self.tool("git",f'if [ "$1" = ls-remote ]; then exec "{self.real}" ls-remote --exit-code "{self.root}/remote.git" "$4"; fi\nexec "{self.real}" "$@"')
        self.tool("flyctl",f'echo "$@" >> "{self.root}/fly.log"')
        self.set_live(self.live)
    def git(self,*args):
        return subprocess.run([self.real,*args],cwd=self.repo,env=self.env,check=True,capture_output=True,text=True).stdout.strip()
    def commit(self,name):
        (self.repo/(name+".txt")).write_text(name);self.git("add","-A");self.git("commit","-q","-m",name);return self.git("rev-parse","HEAD")
    def tool(self,name,body):
        path=self.bin/name;path.write_text("#!/bin/sh\n"+body+"\n");path.chmod(0o755)
    def set_live(self,sha):
        self.tool("curl","echo '"+json.dumps({"schema":1,"application":"lv-robotics","commit":sha})+"'")
    def run_script(self,*args,answer=""):
        r=subprocess.run(["bash",str(SCRIPT),*args],cwd=self.repo,env={**self.env,"PATH":f"{self.bin}:{os.environ['PATH']}"},input=answer,capture_output=True,text=True)
        log=self.root/"fly.log"
        return r.returncode,r.stdout+r.stderr,"deploy" in (log.read_text() if log.exists() else "")
    def test_main_check_is_unchanged(self):
        self.tool("curl","exit 1")
        code,out,deployed=self.run_script(self.main)
        self.assertEqual(code,0,out);self.assertIn("READ-ONLY PREFLIGHT COMPLETE",out);self.assertFalse(deployed)
    def test_release_branch_check_lists_changes(self):
        code,out,deployed=self.run_script(self.release,"--branch=release/photos")
        self.assertEqual(code,0,out);self.assertIn("photos.txt",out);self.assertNotIn("other.txt",out);self.assertFalse(deployed)
    def test_release_commit_needs_its_branch_named(self):
        code,out,_=self.run_script(self.release);self.assertEqual(code,1);self.assertIn("not current remote main",out)
    def test_other_branches_and_options_are_refused(self):
        for option in ("--branch=feature/x","--branch=release/../main","--branch=release/","--branch=","--force"):
            with self.subTest(option=option):
                code,_,deployed=self.run_script(self.feature,option,"--deploy");self.assertEqual(code,2);self.assertFalse(deployed)
    def test_branch_without_the_live_commit_is_refused(self):
        self.set_live(self.main)
        code,out,deployed=self.run_script(self.release,"--branch=release/photos","--deploy",answer=f"lv-robotics {self.release}\n")
        self.assertEqual(code,1);self.assertIn("does not contain live commit",out);self.assertFalse(deployed)
    def test_unreadable_live_release_is_refused(self):
        for body in ("exit 22","echo '{}'","echo not-json"):
            with self.subTest(body=body):
                self.tool("curl",body)
                code,_,deployed=self.run_script(self.release,"--branch=release/photos","--deploy",answer=f"lv-robotics {self.release}\n")
                self.assertEqual(code,1);self.assertFalse(deployed)
    def test_deploy_requires_typed_confirmation(self):
        args=(self.release,"--branch=release/photos","--deploy")
        code,_,deployed=self.run_script(*args,answer="yes\n");self.assertEqual(code,1);self.assertFalse(deployed)
        code,out,deployed=self.run_script(*args,answer=f"lv-robotics {self.release}\n");self.assertEqual(code,0,out);self.assertTrue(deployed)
if __name__=="__main__": unittest.main()
