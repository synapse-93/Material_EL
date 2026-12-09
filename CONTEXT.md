# CONTEXT.md — Live Session State

> Keep strictly under **120 lines**. Update at the end of every phase or session.

## Current Phase
- **Phase 0: Architecture & Portable Agent Docs — COMPLETE**
- **Next Up: Phase 1 — Workspace Reconciliation, Verified Dataset, Deterministic Engine & Verification**

## Completed
- Inspected workspace layout and existing assets without modifying application code.
- Created/updated portable, model-agnostic documentation system:
  - `AGENTS.md` (invariants, code/UI rules, session start/handoff protocol)
  - `ARCHITECTURE.md` (Next.js App Router blueprint, exact TS interfaces, ASCII data flow, API JSON contracts)
  - `CONTEXT.md` (live session state)
  - `README.md` (human quickstart, `.env.local` setup, verification commands)

## Key Decisions
- **Strict Math vs. AI Boundary**: Deterministic TypeScript (`src/lib/engine.ts`) owns all screening, Ashby physics indices, TOPSIS ranking, and Pareto optimality. Gemini (`@google/genai`) is strictly limited to NL mission parsing and grounded trade-off explanation with flat JSON Schemas + Zod validation.
- **Zero-Crash Demos**: Both API routes include deterministic server-side fallbacks when `GEMINI_API_KEY` is absent or unavailable.
- **Target Stack**: Next.js App Router, TypeScript (`strict: true`), Tailwind CSS, Recharts, `@google/genai`, Zod.
- **UI Philosophy**: Minimal, high-contrast engineering-editorial workbench (`tabular-nums`, crisp hairline borders, no generic AI gradient cards).

## Known Issues / Blockers
- **Existing Prototype on Disk**: Workspace currently contains an earlier Vite + Express implementation (`vite.config.ts`, `index.html`, `server/index.ts`, `src/engine/*`, `src/App.tsx`, `src/components/*`), raw CSV/JSON sources archived in `_raw_archive/`, and a 40-material dataset in `src/data/materials.json` (`cost_per_kg_inr`, `machinability_rating`) + `src/data/components.json`.
- **Schema / Stack Alignment Needed in Phase 1**:
  1. Reconcile stack choice: migrate to Next.js App Router (`src/app/api/*`, `src/lib/engine.ts`) or confirm keeping Vite+Express.
  2. Standardize field names (`cost_inr_per_kg` / `machinability_1_to_5` vs. existing `cost_per_kg_inr` / `machinability_rating`) across `src/data/materials.json`, `src/lib/engine.ts`, and `scripts/verify-engine.ts`.
  3. Confirm whether `_raw_archive/` should be renamed/copied to `reference/` or kept gitignored.

## Exact Next Step
Execute **Phase 1**:
1. Reconcile workspace cleanly to the Next.js App Router scaffold (preserving curated source data from `_raw_archive/` into `reference/` as needed and removing obsolete Vite/Express boilerplate).
2. Finalize verified `src/data/materials.json` (35–45 UAV materials) and `src/data/components.json` (5 UAV components) matching `ARCHITECTURE.md` field names exactly.
3. Consolidate pure deterministic engine in `src/lib/engine.ts` (`filterCandidates`, `computeAshbyIndex`, `rankWithTOPSIS`, `computeParetoFrontier`, `computeCategoryTop3`).
4. Implement and pass `npx tsx scripts/verify-engine.ts` (Rotor Arm CFRP #1 + Pareto checks; Electronics Bay disqualifying CFRP & all metals with explicit RF/conductivity reasons).
5. Update `CONTEXT.md` upon Phase 1 completion.
