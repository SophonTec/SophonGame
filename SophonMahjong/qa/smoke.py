"""Play the four rulesets from the browser, with accelerated opponent animations."""

from playwright.sync_api import sync_playwright, expect
import os

url = "http://127.0.0.1:" + str(int(os.environ.get("PORT", "18642"))) + "/"
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_BIN"))
    for idx, rule in enumerate(["classic", "sichuan", "riichi", "mcr"]):
        page = browser.new_page(
            viewport={
                "width": [1440, 390, 320, 768][idx],
                "height": [900, 844, 720, 1024][idx],
            }
        )
        page.set_default_timeout(7000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on(
            "response",
            lambda r: errors.append([r.status, r.url]) if r.status >= 400 else None,
        )
        page.add_init_script(
            """let seed=179;Math.random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);const nativeTimer=window.setTimeout.bind(window);window.setTimeout=(f,t,...args)=>nativeTimer(f,t>100?8:t,...args)"""
        )
        page.goto(url, timeout=24000)

        def btn(n):
            return page.locator('[data-do="' + n + '"]').first

        btn("new").click()
        btn("pick-" + rule).click()
        btn("level-hard").click()
        btn("start").click()
        btn("lang-en").click()
        expect(page.locator("html")).to_have_attribute("lang", "en")
        assert page.evaluate("""() => {
            const rect = selector => document.querySelector(selector).getBoundingClientRect()
            return rect('.compass').width > 40 && rect('.rack').height > 10 &&
                [...document.querySelectorAll('.piece')].every(el =>
                    el.getBoundingClientRect().bottom <= rect('.felt').bottom)
        }""")
        btn("rules").click()
        expect(page.locator("dialog")).to_be_visible()
        page.keyboard.press("Escape")
        if rule == "sichuan":
            btn("hint").click()
            expect(page.locator(".piece.selected")).to_have_count(3)
            btn("give").click()
            btn("miss-0").click()

        def state():
            return page.evaluate('JSON.parse(localStorage.getItem("sophon-mj-1game"))')

        s = state()
        assert s["rule"] == rule and s["level"] == "hard"
        btn("hint").click()
        btn("discard").click()
        btn("undo").click()
        assert state()["seats"][0]["hand"] == s["seats"][0]["hand"]
        page.reload(timeout=24000)
        expect(page.locator(".hand")).to_be_visible()
        assert state() == s
        expect(page.locator("html")).to_have_attribute("lang", "en")
        btn("lang-zh").click()
        page.evaluate("""window.actions=0;window.overflow=[];window.tester=setInterval(()=>{
   if(document.documentElement.scrollWidth>innerWidth)window.overflow.push(document.documentElement.scrollWidth)
   const b=sel=>document.querySelector(sel)
   if(b('dialog[open]')){clearInterval(tester);return}
   const pick=b('.actions .win, [data-do=skip]')||b('.actions .call')||b('[data-do=pass]')||b('[data-do=discard]:enabled')
   if(pick){actions++;if(actions>6)document.body.dataset.mid='yes';pick.click()}
   else if(b('.piece:enabled')){if(b('[data-do=hint]:enabled'))b('[data-do=hint]').click();else b('.piece:enabled').click()}
  },45)""")
        try:
            page.wait_for_selector("body[data-mid], dialog[open]", timeout=17000)
            page.screenshot(path=rule + "-table.png", full_page=True)
            page.wait_for_selector("dialog[open]", timeout=40000)
            assert state()["phase"] == "end"
            print(
                rule,
                "OK",
                len(state()["log"]),
                len(state()["wins"]),
                page.evaluate("Math.max(0,...overflow)"),
                errors,
                flush=True,
            )
            page.screenshot(path=rule + "-result.png", full_page=True)
            assert not errors
            assert not page.evaluate("overflow.length")
            page.locator("dialog [data-do=again]").click()
            assert len(state()["log"]) == 0
        except Exception:
            print(rule, errors, page.locator("body").inner_text()[-500:], flush=True)
            page.screenshot(path="fail.png", full_page=True)
            raise
        page.close()
    browser.close()
