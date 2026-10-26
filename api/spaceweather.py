import json
import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline" / "src"))

from sentinel.build import spaceweather_payload, utcnow
from sentinel.http import get_json


def fetch(url):
    return get_json(url, timeout=6)


def respond(fetch, now):
    body = json.dumps(spaceweather_payload(fetch, now)).encode()
    return 200, {
        "Content-Type": "application/json",
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    }, body


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        status, headers, body = respond(fetch, utcnow)
        self.send_response(status)
        for k, v in headers.items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)
