import hmac
import json
import os
import urllib.request
from http.server import BaseHTTPRequestHandler

HEADERS = {"Content-Type": "application/json", "Cache-Control": "no-store"}


def _post(url):
    req = urllib.request.Request(url, data=b"", method="POST")
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.status


def respond(auth_header, env, post):
    secret = env.get("CRON_SECRET") or ""
    if not secret or not hmac.compare_digest((auth_header or "").encode(), f"Bearer {secret}".encode()):
        return 401, HEADERS, json.dumps({"error": "unauthorized"}).encode()
    url = env.get("DEPLOY_HOOK_URL") or ""
    try:
        if not url or not 200 <= post(url) < 300:
            raise OSError
    except Exception:
        return 502, HEADERS, json.dumps({"triggered": False}).encode()
    return 200, HEADERS, json.dumps({"triggered": True}).encode()


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        status, headers, body = respond(self.headers.get("Authorization"), os.environ, _post)
        self.send_response(status)
        for k, v in headers.items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)
