import tempfile
import unittest
from pathlib import Path

import httpx
from app.main import create_app
from app.settings import Settings


class PagesTest(unittest.IsolatedAsyncioTestCase):
    async def test_deep_links_serve_shell_with_assets_and_leave_api_protected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "assets").mkdir()
            (root / "assets/main.js").write_text("export {};")
            (root / "index.html").write_text('<html><script src="./assets/main.js"></script></html>')
            app = create_app(Settings(root, root, root, root, frontend_dir=root))
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://localhost") as client:
                for path in ("/learn", "/games", "/review/" + "a" * 32, "/play/" + "b" * 32):
                    response = await client.get(path)
                    self.assertEqual(response.status_code, 200, path)
                    self.assertIn('src="/assets/main.js"', response.text)
                    self.assertIn("frame-ancestors 'self'", response.headers["content-security-policy"])
                    self.assertEqual(response.headers["cache-control"], "no-store")
                self.assertIn('src="./assets/main.js"', (await client.get("/")).text)
                self.assertEqual((await client.get("/assets/main.js")).status_code, 200)
                self.assertEqual((await client.get("/unknown")).status_code, 404)
                self.assertNotEqual((await client.get("/review/not-a-game")).status_code, 200)
                self.assertEqual((await client.get("/api/games/" + "a" * 32)).status_code, 401)
