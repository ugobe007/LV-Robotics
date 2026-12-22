"""Local-only inquiry regression. Never launches an email app or sends data."""
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright, expect

ORIGIN = "http://127.0.0.1:8080"
cases = [
    ("contact", "info@lvrobotics.org", {"name":"Test Member","email":"fixture@example.test","subject":"Robot & AI","message":"Test message"}),
    ("sponsorship", "partnerships@lvrobotics.org", {"organization":"Fixture company","name":"Test Sponsor","email":"fixture@example.test","message":"Test message"}),
]
with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (1280,390,320):
        for kind, recipient, fields in cases:
            page = browser.new_page(viewport={"width":width,"height":900}, reduced_motion="reduce")
            page.route("**/*",lambda r:r.continue_() if r.request.url.startswith(ORIGIN+"/") and "/rfr-api/" not in r.request.url else r.abort())
            path = ORIGIN + "/" + kind + ".html"
            page.goto(path)
            form = page.locator("form[data-inquiry]")
            submit = form.get_by_role("button",name="Prepare email draft")
            draft = form.locator("[data-inquiry-draft]")
            expect(submit).to_be_enabled()
            expect(form.locator('a[href="mailto:'+recipient+'"]')).to_be_visible()
            submit.click()
            expect(draft).to_be_hidden()
            for key,value in fields.items():
                form.locator('[name="'+key+'"]').fill(value)
            if kind == "sponsorship":
                form.locator('[name="type"]').select_option("hack-5000")
            submit.click()
            expect(draft).to_be_visible()
            expect(form.locator("[data-inquiry-status]")).to_contain_text("Nothing has been sent")
            url = urlsplit(draft.get_attribute("href"))
            assert url.scheme == "mailto" and url.path == recipient
            body = parse_qs(url.query)["body"][0]
            assert fields["name"] in body and fields["email"] in body and fields["message"] in body
            if kind == "sponsorship":
                assert "Challenge" in body
                form.locator('[name="type"]').select_option("hack-2500")
                expect(draft).to_be_hidden()
                submit.click()
                expect(draft).to_be_visible()
            expect(form.locator('[name="name"]')).to_have_value(fields["name"])
            assert page.url == path
            page.screenshot(path=f"ces-screenshots/inquiry-{kind}-{width}.png",animations="disabled",full_page=True)
            form.locator('[name="name"]').fill("Changed")
            expect(draft).to_be_hidden()
            assert draft.get_attribute("href") is None
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
            page.close()
    page = browser.new_page(java_script_enabled=False)
    page.route("**/*",lambda r:r.continue_() if r.request.url.startswith(ORIGIN+"/") else r.abort())
    for kind,recipient,_ in cases:
        page.goto(ORIGIN+"/"+kind+".html")
        form=page.locator("form[data-inquiry]")
        expect(form.locator('button[type="submit"]')).to_be_disabled()
        expect(form.locator('a[href="mailto:'+recipient+'"]')).to_be_visible()
    browser.close()
print("PASS local inquiry behavior: six responsive cases and two no-JS fallbacks.")
