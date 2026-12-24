"""Full admin link + mocked server-authenticated identity; no real network/account."""
import contextlib,functools,http.server,json,os,tempfile,threading
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
FIXTURE={"schema":1,"status":"review_required","date_pacific":"2026-12-22","daily_candidates":[{"title":"Fixture robot pilot","url":"https://example.org/robot","source":"Example publisher","published_at":"2026-12-22T19:00:00Z","section":"Robots at Work","evidence_hint":"pilot only"}],"weekly_reviewed_headlines":[],"manual_editor_notes":[]}
MOCK="""window.supabase = {
  createClient() {
    return {
      auth: {
        getUser: async () => ({data:{user:{id:'fixture',email:'fixture@example.invalid'}}}),
        onAuthStateChange(cb) { window.fixtureAuthChange=cb; },
        signOut: async () => {}
      },
      from(name) {
        return { select() {
          if (name==='posts') return Promise.resolve({count:0});
          return { eq() { return { maybeSingle: async () => ({data:{role:window.fixtureRole}}) }; } };
        } };
      }
    };
  }
};"""
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
def main():
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT))
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    origin=f'http://127.0.0.1:{server.server_port}'
    try:
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
            fixture=Path(tmp)/'editorial-desk.json';fixture.write_text(json.dumps(FIXTURE))
            browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None)
            for width,height in [(1440,900),(390,844),(320,800)]:
                page=browser.new_page(viewport={'width':width,'height':height},accept_downloads=True)
                page.add_init_script("window.fixtureRole='super_admin';")
                def route(r):
                    if r.request.url.startswith(origin+'/'):r.continue_()
                    elif 'cdn.jsdelivr.net/npm/@supabase/supabase-js' in r.request.url:r.fulfill(body=MOCK,content_type='application/javascript')
                    else:r.abort()
                page.route('**/*',route)
                page.goto(origin+'/admin.html')
                page.get_by_role('button',name='Editorial Desk',exact=True).click()
                expect(page.get_by_role('heading',name='The Editor-in-Chief')).to_be_visible()
                page.locator('#editorial-root input[type=file]').set_input_files(fixture)
                expect(page.get_by_text('Fixture robot pilot',exact=True)).to_be_visible()
                page.get_by_label('Include in edition').check()
                page.get_by_label('I checked the original source and evidence status').check()
                page.get_by_label('My editorial analysis').fill('A pilot is not proof of production.')
                page.get_by_label('Homepage featured story').select_option('https://example.org/robot')
                approve=page.get_by_role('button',name='Approve current edition')
                export=page.get_by_role('button',name='Export approved website edition')
                expect(export).to_be_disabled();approve.click();expect(export).to_be_enabled()
                with page.expect_download() as info:export.click()
                packet=json.loads(Path(info.value.path()).read_text());assert packet['approved'] and packet['stories'][0]['analysis']=='A pilot is not proof of production.'
                page.get_by_label('My editorial analysis').fill('Revised analysis');expect(export).to_be_disabled()
                approve.click();expect(export).to_be_enabled()
                # Revoked role cannot export even if the UI was previously approved.
                page.evaluate("window.fixtureRole='moderator'")
                export.click();expect(page.get_by_text('Your administrator access changed. Reload and sign in.')).to_be_visible()
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
                screenshot_dir=os.getenv('EDITORIAL_SCREENSHOTS')
                if screenshot_dir:
                    Path(screenshot_dir).mkdir(parents=True,exist_ok=True)
                    page.screenshot(path=str(Path(screenshot_dir)/f'editorial-{width}.png'))
                page.evaluate("window.fixtureAuthChange('SIGNED_OUT',null)")
                expect(page.locator('#adminWorkspace')).to_be_hidden()
                assert page.locator('#editorial-root').inner_text()==''
                page.close();print(f'PASS full administrator review workflow {width}px',flush=True)
            page=browser.new_page();page.add_init_script("window.fixtureRole='moderator';");page.route('**/*',route);page.goto(origin+'/admin.html')
            expect(page.get_by_text('A verified super-administrator account is required.')).to_be_visible();expect(page.locator('#adminWorkspace')).to_be_hidden();page.close()
            browser.close()
    finally:server.shutdown()
if __name__=='__main__':main()
