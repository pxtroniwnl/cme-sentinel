---
name: validate-syntax
description: Run the CI `validate-syntax` check locally — byte-compiles the fetch_*.py collectors to catch syntax errors without executing them or hitting the network. Use before pushing, after editing anything under scripts/, or when reproducing a red `validate-syntax` job.
---

# validate-syntax

Local mirror of the `validate-syntax` job in `.github/workflows/ci.yml`.

## Run it

From the repository root, with the venv active:

```bash
source .venv/bin/activate
python -m py_compile scripts/fetch_*.py
```

Exit code `0` means every collector parses. `py_compile` only *compiles* — it does
not import, so there is no network access and no side effects on `data/`.

## Gotcha: the CI job does not actually fail

The workflow runs:

```bash
python -m py_compile scripts/fetch_*.py 2>&1 | tail -5
```

The pipeline's exit status is `tail`'s, which is always `0`. So **the CI job passes
even when a collector has a syntax error** — the traceback is printed and then
discarded. Do not copy that pipe into the local run; run `py_compile` bare so the
exit code is meaningful.

## Wider sweep (optional)

CI only covers `scripts/fetch_*.py`. To check the rest of the Python tree:

```bash
python -m compileall -q scripts apps packages tests
```

This is broader than CI and may surface pre-existing issues. Report them, but do
not treat them as a `validate-syntax` regression.
