---
name: link-check
description: Run the CI `link-check` job locally — crawls the relative links in the documentation with lychee and reports dead ones. Use after editing any Markdown under docs/, README, CHANGELOG or notebooks/, before opening a PR, or when investigating a Docs workflow failure. Note the CI job is non-blocking, so this is the only place broken links actually surface.
---

# link-check

Local mirror of the `link-check` job in `.github/workflows/docs.yml`.

## Run it

```bash
lychee --no-progress --exclude-path data --exclude-path .venv \
  $(git ls-files '*.md')
```

Use `git ls-files` rather than CI's literal `'**/*.md'`. In CI the checkout has no
`.venv` or `node_modules`, but locally those trees hold thousands of vendored
Markdown files that would drown the real results. `git ls-files` lints exactly the
files the repository tracks, which is what CI sees.

Lychee by default only checks **relative** file links and fragments; use
`--include-fragments` to also validate `#anchor` targets inside each document.

## Installing lychee

`lychee` is a Rust binary and is often absent. No `cargo`, `brew` or `docker` may be
available. Grab a prebuilt release binary instead:

```bash
LYCHEE_VER=0.15.1
curl -sSL "https://github.com/lycheeverse/lychee/releases/download/v${LYCHEE_VER}/lychee-v${LYCHEE_VER}-x86_64-unknown-linux-gnu.tar.gz" \
  | tar -xz -C "$HOME/.local/bin" lychee
```

If that fails, try the `aarch64-unknown-linux-gnu` asset on ARM, or install via
`cargo install --locked lychee`.

## Gotcha: the CI job cannot fail

The workflow sets both of these on the lychee step:

```yaml
continue-on-error: true   # on the job
fail: false               # on the action input
```

So the job is advisory: it prints broken links and goes green regardless. A green
`link-check` on GitHub is not evidence that links are healthy — running it locally is
the only real check. Treat any hit it reports as a genuine defect to fix.

## Scope

`.markdownlint.json` ignores nothing for lychee, and `data/` plus `.venv` are
excluded. Vendored third-party skills under `.opencode/skills/` **are** crawled; if
they produce noise from upstream links, exclude that path rather than editing the
vendored files.
