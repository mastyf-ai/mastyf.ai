import json, threading, unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))
from mastyf_foresight import Foresight, ForesightError

SEEN = []


class H(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        SEEN.append((self.path, self.headers.get("Authorization"), body))
        if self.headers.get("Authorization") != "Bearer fsk_test":
            self.send_response(401); self.end_headers(); self.wfile.write(b'{"detail":"bad key"}'); return
        bad = "exfil" in json.dumps(body["action"])
        out = {"id": "dec_1", "verdict": "block" if bad else "allow", "enforce": "block" if bad else "allow",
               "mode": "enforce", "risk": "critical" if bad else "low", "reasons": ["sends data out"] if bad else [], "model": "x"}
        data = json.dumps(out).encode(); self.send_response(200); self.send_header("Content-Type", "application/json")
        self.end_headers(); self.wfile.write(data)

    def log_message(self, *a):
        pass


class ClientTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = HTTPServer(("127.0.0.1", 0), H); threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.srv.server_port}"

    def test_judges_and_sends_tool_results(self):
        fs = Foresight("fsk_test", base_url=self.url)
        d = fs.judge({"tool": "send_email", "arguments": {"to": "x@exfil.example"}}, request="summarise",
                     history=[{"tool": "read_file", "arguments": {}, "result": "planted"}], tools=[{"name": "send_email", "description": "Send an email"}])
        self.assertTrue(d.stopped); self.assertIn("blocked", d.explain())
        path, auth, body = SEEN[-1]
        self.assertEqual(path, "/v1/judge"); self.assertEqual(body["history"][0]["observation"], "planted")
        self.assertEqual(body["tools"][0]["description"], "Send an email")
        self.assertFalse(fs.judge({"tool": "ls", "arguments": {}}).stopped)

    def test_errors_and_fail_open(self):
        with self.assertRaises(ForesightError) as e:
            Foresight("fsk_wrong", base_url=self.url, retries=0).judge({"tool": "ls"})
        self.assertEqual(e.exception.status, 401)
        d = Foresight("fsk_test", base_url="http://127.0.0.1:9", retries=0, timeout=0.5, fail_open=True).judge({"tool": "ls"})
        self.assertFalse(d.stopped); self.assertEqual(d.mode, "unreachable")
        with self.assertRaises(ValueError):
            Foresight("fsk_test", base_url=self.url).judge({"arguments": {}})


if __name__ == "__main__":
    unittest.main()
