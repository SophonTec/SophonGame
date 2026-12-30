"""Browser checks for the Grove game. All moves are made in an isolated profile."""

import os
from playwright.sync_api import expect, sync_playwright

base = os.getenv("GROVE_URL", "http://127.0.0.1:18672/?game=sokoban&lang=zh")

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
    page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True)
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base, wait_until="networkidle", timeout=30000)

    def click(key):
        page.locator(f'[data-action="{key}"]:visible').first.click()

    def moves(n):
        expect(page.locator("#stat0")).to_have_text(str(n))

    def pick(n):
        click("list")
        click("tab" + str(n // 20))
        click("room" + str(n))

    moves(0)
    touch = page.context.new_cdp_session(page)
    rect = page.locator(".yard").bounding_box()
    for kind, x in [("touchStart", 80), ("touchMove", 130), ("touchEnd", 0)]:
        touch.send(
            "Input.dispatchTouchEvent",
            {"type": kind, "touchPoints": [{"x": x, "y": rect["y"] + 70}] if x else []},
        )
    moves(1)
    click("undo")
    moves(0)
    page.wait_for_timeout(300)
    page.locator('[data-tile="8"]').tap()
    moves(3)
    click("reset")
    click("retry")
    click("hint")
    page.locator(".suggest").tap()
    moves(1)
    page.reload(wait_until="networkidle", timeout=30000)
    moves(1)
    click("undo")
    moves(0)
    page.locator('[data-tile="24"]').tap()
    moves(1)
    page.keyboard.press("ArrowRight")
    moves(2)
    expect(page.locator(".delivered")).to_have_count(1)
    click("reset")
    click("close")
    moves(2)
    click("reset")
    click("retry")
    moves(0)
    for k in ["d", "w", "s", "d"]:
        page.keyboard.press(k)
    expect(page.locator("dialog")).to_be_visible()
    expect(page.locator(".delivered")).to_have_count(2)
    page.locator('dialog [data-action="next"]').click()
    expect(page.locator(".levelhead h2")).to_have_text("第 02 关")
    click("en")
    expect(page.locator("a.home")).to_have_attribute(
        "href", "https://boardgame.sophontex.com/?lang=en"
    )
    click("help")
    expect(page.locator("dialog")).to_contain_text("red panda")
    click("close")
    click("list")
    expect(page.locator(".cleared")).to_have_count(1)
    expect(page.locator(".cleared small")).to_have_text("4")
    click("close")
    pick(99)
    expect(page.locator(".levelhead h2")).to_have_text("Level 100")
    page.keyboard.press("h")
    page.locator(".suggest").click()
    moves(1)
    pick(42)
    pick(99)
    moves(1)
    for w, h in [
        (320, 620),
        (360, 700),
        (390, 844),
        (414, 896),
        (768, 1024),
        (820, 1040),
        (900, 720),
        (1365, 768),
        (1600, 960),
    ]:
        page.set_viewport_size({"width": w, "height": h})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
            w,
            h,
        )
        assert page.locator(".yard").bounding_box()["width"] > 200
    for lang in ["zh", "en"]:
        click(lang)
        pick(0)
        moves(4)
        expect(page.locator(".actions [data-action=next]")).to_be_visible()
        pick(99)
    assert not errors, errors
    print(
        "PASS movement, hint, push, undo, reset, completion, selection, save, locale, mobile and desktop"
    )
    browser.close()
