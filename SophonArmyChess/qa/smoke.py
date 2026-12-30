"""Run on a local build with an isolated Playwright profile per mode."""

import os
from playwright.sync_api import sync_playwright, expect

url = "http://127.0.0.1:%d/" % int(os.environ.get("PORT", "18652"))
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_BIN"))
    for mode, w, h in [("hidden", 1440, 900), ("open", 390, 844), ("flip", 320, 680)]:
        page = browser.new_page(
            viewport={"width": w, "height": h}, reduced_motion="reduce"
        )
        page.set_default_timeout(5500)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on(
            "response", lambda r: errors.append(r.status) if r.status >= 400 else None
        )
        page.add_init_script("""let seed=187;Math.random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
    const native=window.setTimeout.bind(window);
    window.setTimeout=(fn,t,...rest)=>native(fn,window.speed?3:t,...rest);""")
        page.goto(url, timeout=30000)
        page.wait_for_load_state("networkidle", timeout=30000)

        def btn(k):
            return page.locator('[data-id="' + k + '"]').first

        def state():
            return page.evaluate(
                'JSON.parse(localStorage.getItem("sophon-junqi-v1-game"))'
            )

        assert page.locator(".square").count() == 60
        assert page.locator(".medal").count() == 25
        btn("sound").click()
        btn("en").click()
        btn("rules").click()
        expect(page.locator("dialog")).to_be_visible()
        page.keyboard.press("Escape")
        page.locator("#level").select_option("hard")
        assert state()["level"] == "hard"
        btn("shuffle").click()
        s = state()
        flag = s["board"].index(12)
        btn("cell-" + str(flag)).click()
        btn("cell-30").click()
        assert state() == s
        btn("cell-" + str(114 - flag)).click()
        assert state()["board"][114 - flag] == 12
        if mode == "open":
            btn("mode-open").click()
        if mode == "flip":
            btn("mode-flip").click()
            page.locator("dialog #level").select_option("normal")
            btn("confirm").click()
            assert page.locator(".down").count() == 50
        else:
            btn("start").click()
        s = state()
        assert not s["setup"] and s["mode"] == mode
        assert page.locator(".medal").count() == dict(hidden=25, open=0, flip=50)[mode]
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        btn("hint").click()
        page.locator(".advised").click()
        expect(btn("hint")).to_be_enabled(timeout=6000)
        assert len(state()["log"]) == 2
        btn("undo").click()
        assert state() == s
        page.reload(timeout=30000)
        expect(page.locator("html")).to_have_attribute("lang", "en")
        expect(btn("hint")).to_be_enabled()
        assert state() == s
        btn("zh").click()
        btn("mode-hidden").click() if mode == "hidden" else btn("more").click()
        page.keyboard.press("Escape")
        page.evaluate("""window.speed=true;window.overflow=false;window.loop=setInterval(()=>{
    if(document.documentElement.scrollWidth>innerWidth)overflow=true
    if(document.querySelector("dialog[open]")){clearInterval(loop);return}
    const h=document.querySelector('[data-id="hint"]:enabled')
    if(h){h.click();document.querySelector('.advised').click()}
  },32)""")
        page.wait_for_selector("dialog[open]", timeout=40000)
        end = state()
        assert end.get("finish"), end.get("log", [])[-1]
        assert not page.evaluate("window.overflow")
        assert not errors, errors
        print(mode, len(end["log"]), end["finish"], "OK", flush=True)
        page.screenshot(path=mode + "-end.png", full_page=True)
        btn("again").click()
        assert not state()["log"]
        page.close()
    browser.close()
