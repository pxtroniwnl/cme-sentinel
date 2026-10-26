import json
import sys
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend" / "src"))

from sentinel.build import cme_payload, donki_fetch, utcnow


def fetch(url):
    return donki_fetch(url, timeout=8)


def respond(query, fetch, now):
    q = parse_qs(query)
    today = now().date()
    try:
        start = q.get("start", [(today - timedelta(days=30)).isoformat()])[0]
        end = q["end"][0] if "end" in q else \
            min(date.fromisoformat(start) + timedelta(days=30), today).isoformat()
        payload = cme_payload(fetch, start, end, now)
    except ValueError as e:
        return 400, {"Content-Type": "application/json", "Cache-Control": "no-store"}, \
            json.dumps({"error": str(e)}).encode()
    ok = payload["source"]["ok"] and payload["storms_source"]["ok"]
    cache = "public, s-maxage=1800, stale-while-revalidate=3600" if ok else "public, s-maxage=60"
    return 200, {"Content-Type": "application/json", "Cache-Control": cache}, json.dumps(payload).encode()


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        status, headers, body = respond(urlsplit(self.path).query, fetch, utcnow)
        self.send_response(status)
        for k, v in headers.items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)
