import argparse
import sys
from pathlib import Path

from sentinel.build import write_catalog
from sentinel.http import SourceError


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="sentinel")
    sub = p.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("catalog")
    c.add_argument("--out", required=True, type=Path)
    args = p.parse_args(argv)
    try:
        r = write_catalog(args.out)
    except SourceError as e:
        print(e, file=sys.stderr)
        return 1
    print(f"{len(r['objects'])} objetos -> {args.out / 'catalog.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
