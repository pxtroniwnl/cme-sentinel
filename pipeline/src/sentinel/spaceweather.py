from __future__ import annotations

from datetime import datetime, timezone

G_THRESHOLDS = (5.0, 6.0, 7.0, 8.0, 9.0)
S_THRESHOLDS = (10, 100, 1e3, 1e4, 1e5)


def _parse(tag: str) -> datetime:
    dt = datetime.fromisoformat(tag.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def _scale(value, thresholds) -> int:
    if value is None:
        return 0
    return sum(value >= t for t in thresholds)


def g_scale(kp: float | None) -> int:
    return _scale(kp, G_THRESHOLDS)


def s_scale(flux_pfu: float | None) -> int:
    return _scale(flux_pfu, S_THRESHOLDS)


def aggregate_wind(wind: list[dict], mag: list[dict], minutes: int = 10) -> list[dict]:
    blocks: dict[datetime, dict[str, list[float]]] = {}
    step = minutes * 60

    def add(rows, fields):
        for r in rows:
            if not r.get("active"):
                continue
            t = _parse(r["time_tag"])
            start = datetime.fromtimestamp(t.timestamp() // step * step, timezone.utc)
            b = blocks.setdefault(start, {k: [] for k in ("speed", "density", "bz", "bt")})
            for key, src in fields:
                if r.get(src) is not None:
                    b[key].append(r[src])

    add(wind, (("speed", "proton_speed"), ("density", "proton_density")))
    add(mag, (("bz", "bz_gsm"), ("bt", "bt")))

    def mean(v):
        return sum(v) / len(v) if v else None

    return [
        {"t": _iso(s), "speed": mean(b["speed"]), "density": mean(b["density"]),
         "bz_min": min(b["bz"]) if b["bz"] else None,
         "bt_max": max(b["bt"]) if b["bt"] else None}
        for s, b in sorted(blocks.items())
    ]


def kp_series(raw: list[dict]) -> list[dict]:
    rows = [{"t": _iso(_parse(r["time_tag"])), "kp": float(r["Kp"])} for r in raw if r.get("Kp") is not None]
    return sorted(rows, key=lambda r: r["t"])


def protons10_series(raw: list[dict]) -> list[dict]:
    rows = [{"t": _iso(_parse(r["time_tag"])), "flux": r["flux"]}
            for r in raw if r.get("energy") == ">=10 MeV" and r.get("flux") is not None]
    return sorted(rows, key=lambda r: r["t"])


def build_spaceweather(wind, mag, kp, protons) -> dict:
    w = aggregate_wind(wind, mag)
    k = kp_series(kp)
    p = protons10_series(protons)
    fields = ("speed", "density", "bz_min", "bt_max")
    lw = {f: next((r[f] for r in reversed(w) if r[f] is not None), None) for f in fields}
    lw["t"] = next((r["t"] for r in reversed(w) if any(r[f] is not None for f in fields)), None)
    lk = k[-1] if k else {}
    lp = p[-1] if p else {}
    g = g_scale(lk.get("kp"))
    s = s_scale(lp.get("flux"))
    return {
        "series": {"wind": w, "kp": k, "protons10": p},
        "latest": {
            "speed": lw.get("speed"), "density": lw.get("density"),
            "bz_min": lw.get("bz_min"), "bt_max": lw.get("bt_max"),
            "kp": lk.get("kp"), "protons10": lp.get("flux"),
            "t_wind": lw.get("t"), "t_kp": lk.get("t"), "t_protons": lp.get("t"),
        },
        "status": {"g": g, "s": s, "storm": g >= 1, "sep": s >= 1},
    }
