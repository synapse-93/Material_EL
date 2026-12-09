# CONTEXT.md — Live Session State

> Keep strictly under **120 lines**. Update at the end of every phase or session.

## Current Phase
- **Phase 2: General-Purpose Prediction Engine v2.0 + Monochrome Stitch Editorial UI — COMPLETE**

## Completed
- **General-Purpose Deterministic Engine (`src/engine/`, v2.0.0)**:
  - `schema.ts`: Strict Zod runtime validation for `MaterialRecord`, `PredictionRequest` (5 UAV presets + `"custom"` safe structured Ashby expressions without `eval()`), `HardConstraints`, auto-normalizing `PriorityWeights`, and structured validation errors.
  - `filter.ts`: Hard-constraint gate with structured rejection tags (`CONDUCTIVITY / RF`, `COST`, `THERMAL`, `STRENGTH`, etc.), exact numeric deficits/overages, and zero-survivor single-constraint `relaxation_suggestions[]` targeting ≥3 unlocked candidates.
  - `ashby.ts`: Safe physics index evaluator (`numerator^exp / denominator^exp`) with divide-by-zero guards, custom `unit` override support, and exact formula/unit formatting.
  - `topsis.ts`: Vector-normalized TOPSIS hardened for `passing.length === 1` (`C_i = 1.0`), zero-variance columns (skipped without division by zero), all-zero weights fallback, and `[0, 1]` clamping.
  - `pareto.ts`: 2D non-dominated frontier (`min cost_inr_per_kg`, `max ashby_index`) sorted ascending by cost.
  - `orchestrator.ts`: Single pure entry point `runMaterialPrediction(request, catalog)` returning versioned `PredictionResult` + deterministic FNV-1a `audit_trace`.
- **Grounded AI Express Backend (`server/index.ts`)**:
  - `POST /api/parse-mission` maps ANY plain-English engineering query to preset or `custom` `PredictionRequest`, validated against `schema.ts`, with deterministic offline fallback.
  - `POST /api/explain-tradeoffs` accepts deterministic `PredictionResult` JSON only; outputs grounded narrative + 3-point validation checklist + offline fallback.
- **Monochrome Apple-Inspired Editorial UI (from Stitch `projects/11389570099841048899`)**:
  - Pure `#FFFFFF` canvas, `#FAFAFA` 300px sticky `ControlRail` (`Simple | Technical`, NL query, 5 presets + `Custom Material Query`, formula builder, collapsible Hard Constraints, 4-slider `Σ = 1.00` weights).
  - `StatusStrip`, `RankedShortlistTable` (editorial list with monochrome `C_i` bars + zero-survivor `"Relax Constraints"` banner), monochrome `AshbyParetoChart` (`Linear X | Log X`), 2-column `GroundedBriefing`, and `SlideOverDrawer` (`Disqualified`, `Compare (up to 3)`, `Category Leaders`, `Datasheet Inspect`).
- **Verification**:
  - `npm run test:engine` passed all 7 test cases (Rotor Arm, Electronics Bay RF gate, custom high-temp bracket `σ_y / ρ` `≥ 250°C`, 0 survivors, 1 survivor, zero-variance TOPSIS, malformed input validation).
  - `npm run build` (`tsc --noEmit && vite build`) exited `0`.
  - `npx tsx scripts/test-api.ts` verified live `/api/health`, `/api/parse-mission`, and `/api/explain-tradeoffs` in offline fallback mode.

## Key Decisions
- Kept existing Vite + React + Tailwind v4 + Recharts + Express stack intact (zero database added).
- Canonicalized `cost_inr_per_kg` and `machinability_1_to_5` in `schema.ts` while normalizing existing JSON transparently via `parseMaterialCatalog()`.
- Strictly light-mode monochrome design (`#FFFFFF`, `#FAFAFA`, `#F7F7F8`, `#0A0A0A`, `#52525B`, `#E4E4E7`, Inter + JetBrains Mono).

## Known Issues / Blockers
- None. Add `GEMINI_API_KEY` to `.env` to switch from `deterministic-fallback` to live Gemini structured outputs.

## Exact Next Step
- Optional visual browser QA on `http://localhost:5173`, add `GEMINI_API_KEY` in `.env` for live LLM testing, or expand `src/data/materials.json` with additional non-UAV industrial alloys/ceramics.
