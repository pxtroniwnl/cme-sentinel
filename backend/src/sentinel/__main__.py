import argparse
import json
import sys
from datetime import timedelta
from pathlib import Path

from sentinel import cases, hazard, sep
from sentinel.build import utcnow, write_catalog
from sentinel.http import SourceError


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="sentinel")
    sub = p.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("catalog")
    c.add_argument("--out", required=True, type=Path)
    k = sub.add_parser("cases")
    k.add_argument("--out", required=True, type=Path)
    h = sub.add_parser("hazard")
    hs = h.add_subparsers(dest="action", required=True)
    hp = hs.add_parser("predict")
    hp.add_argument("--log", required=True, type=Path)
    hp.add_argument("--days", type=int, default=3)
    hp.add_argument("--cmes-file", type=Path)
    hp.add_argument("--model", type=Path, default=hazard.MODEL_PATH)
    ho = hs.add_parser("observe")
    ho.add_argument("--obs", required=True, type=Path)
    hc = hs.add_parser("score")
    hc.add_argument("--log", required=True, type=Path)
    hc.add_argument("--obs", required=True, type=Path)
    hc.add_argument("--out", required=True, type=Path)
    hc.add_argument("--metrics", required=True, type=Path)
    args = p.parse_args(argv)
    try:
        if args.cmd == "hazard":
            return run_hazard(args)
        if args.cmd == "cases":
            r = cases.write_cases(args.out)
            print(f"{len(r['cases'])} casos -> {args.out}")
            return 0
        r = write_catalog(args.out)
    except SourceError as e:
        print(e, file=sys.stderr)
        return 1
    print(f"{len(r['objects'])} objetos -> {args.out / 'catalog.json'}")
    return 0


def run_hazard(args) -> int:
    t = utcnow()
    if args.action == "predict":
        model = hazard.load_model(args.model)
        if args.cmes_file:
            cmes = json.loads(args.cmes_file.read_text())
        else:
            cmes = hazard.fetch_cmes(t.date() - timedelta(days=args.days), t.date())
        seen = {(r["id"], r["model_version"]) for r in hazard.read_jsonl(args.log)}
        feeds = hazard.fetch_feeds()
        rows = hazard.predict_cmes(cmes, feeds, model, t, seen)
        rows += sep.predict_flares(feeds.get("flares") or [], sep.load_model(sep.FLARE_MODEL_PATH), t, seen)
        try:
            flares = sep.normalize_flares(hazard.fetch_donki("FLR", t.date() - timedelta(days=args.days + 1), t.date()))
            rows += sep.predict_cmes(cmes, flares, sep.load_model(), t, seen)
            rows += sep.predict_flares_loc(flares, sep.load_model(sep.FLARE_LOC_MODEL_PATH), t, seen)
        except SourceError as e:
            print(f"sep-v2 omitido: {e}", file=sys.stderr)
        hazard.append_jsonl(args.log, rows)
        print(f"{len(rows)} predicciones nuevas -> {args.log}")
        return 0
    if args.action == "observe":
        merged = hazard.merge_observations(hazard.read_jsonl(args.obs), hazard.observe(hazard.fetch_feeds(), t.date()))
        args.obs.parent.mkdir(parents=True, exist_ok=True)
        args.obs.write_text("".join(json.dumps(r, sort_keys=True) + "\n" for r in merged))
        print(f"{len(merged)} días observados -> {args.obs}")
        return 0
    scored = hazard.read_jsonl(args.out)
    done = {(r["id"], r["model_version"]) for r in scored}
    rows = hazard.score(hazard.read_jsonl(args.log), hazard.read_jsonl(args.obs), done, t)
    hazard.append_jsonl(args.out, rows)
    args.metrics.write_text(json.dumps({"updated_at": hazard._iso(t), "by_version": {
        v: hazard.metrics([r for r in scored + rows if r["model_version"] == v])
        for v in sorted({r["model_version"] for r in scored + rows})}}, indent=2, sort_keys=True) + "\n")
    print(f"{len(rows)} predicciones puntuadas -> {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
