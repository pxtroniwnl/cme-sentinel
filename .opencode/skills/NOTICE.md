# Third-party notices

Skills under `.opencode/skills/` are **vendored verbatim** from third-party
repositories. Each keeps its upstream license and content unmodified, so do not
"fix" lint or formatting issues inside them — update the source instead.

The linter excludes this directory via `.markdownlint-cli2.jsonc`.

## `scroll-world/`

| | |
|---|---|
| Source | <https://github.com/oso95/scroll-world> |
| Path upstream | `skills/scroll-world/` |
| Commit | `71cc36d3bb150248ae36a2c552f9cbf88802a79c` |
| License | MIT — Copyright (c) 2026 cyw |

Requires external tooling at runtime: the Monid CLI (default video backend,
pay-per-clip in USD) or the Higgsfield CLI as fallback, plus `ffmpeg`/`ffprobe` and
Python with Pillow. Running it costs money; the vendored copy itself does not.

## `landing-page-design/`

| | |
|---|---|
| Source | <https://github.com/elayadesign/ai-design-skills> |
| Path upstream | `skills/landing-page-design/` |
| Commit | `1c1e97cb9878e236552c772092dda7adcdddbcb2` |
| License | MIT — Copyright (c) 2026 Elaya |

## `validate-syntax/`, `build-placeholder/`, `link-check/`

Not vendored. Written for this repository. `build-placeholder` and `link-check`
exist because the same-named CI jobs cannot fail: the first is a placeholder
`echo`, and the second sets `continue-on-error: true` plus `fail: false`.

## Updating a vendored skill

```bash
git clone --depth 1 https://github.com/oso95/scroll-world.git /tmp/sw
cp -R /tmp/sw/skills/scroll-world .opencode/skills/scroll-world
```

Then update the commit SHA and contents of the table above.
