@AGENTS.md

# CLAUDE.md

Read `AGENTS.md` in full before touching anything; it is the source of truth.

- Docs: follow AGENTS.md → "Keeping docs in sync". Any change to endpoints, stored data, the build pipeline, data sources, deploy or the user journey updates `docs/architecture.md` (diagrams + changelog) and, for data sources, `docs/data-sources.md`.
- Log every change, evaluation and decision, including what each notebook found and why, in `docs/decisions.md` (what, result, decision, why). No plans or specs in the repo.
- Models: any model added, changed, retrained or retired updates `docs/models.md` immediately, in the same PR (what, why, why not the alternatives, validation, limits).
- Science: honest limits are part of the product. See AGENTS.md → "Honest science".
