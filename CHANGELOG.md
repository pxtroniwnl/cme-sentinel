# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Docs**: Complete repository documentation structure (`docs/` with physics, data, architecture, API, guides, glossary)
- **Docs**: Architecture Decision Records (ADRs 0001–0005) covering technology stack (CesiumJS+FastAPI), Time Machine with historical TLE selection (±7 days), probabilistic risk model (separate drag/SEP + uncertainty), uncertainty representation (min–max window, blurred cone)
- **Docs**: Canonical gotchas compendium (`docs/data/gotchas.md`) consolidating all known pitfalls (OMNI HAPI, BZ_GSM_min, DONKI ndarray/GST→CME, gp_history DECAY_DATE, Gunter)
- **Docs**: Physics documentation (causal chain, geomagnetism SYM-H vs Dst, CME propagation + uncertainty, SEP/radiation, orbital drag/LEO sensitivity)
- **Docs**: Data dictionaries (OMNI, DONKI, gp_history, Gunter) with traceability and attribution requirements
- **Docs**: Architecture (overview, data flow, end-to-end with replay/Time Machine)
- **Docs**: API overview (endpoints, deterministic caching, chunked ranges, traceability metadata)
- **Docs**: Developer/User guides (NTFS symlink, setup, Time Machine, modes divulgativo/investigación, layers)
- **Docs**: `CONTRIBUTING.md`, `CHANGELOG.md`, `scripts/README.md`, `notebooks/README.md`

## [0.1.0] - TBD

### Added

- Planned: API scaffold (FastAPI), Web scaffold (CesiumJS+Vite+TS), packages/core (physics pure), Time Machine replay, risk layers (drag+SEP) with uncertainty, Starlink Feb-2022 validation.
