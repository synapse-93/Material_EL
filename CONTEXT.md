# CONTEXT.md — Live Session State

> Keep strictly under **120 lines**. Update at the end of every phase or session.

## Current Phase
- **Phase 3: Live Gemini Fix, 48-Material Electrical/Thermal Catalog & General-Purpose Parser — COMPLETE**

## Completed
- **Root-Cause Fix for Silent Gemini Fallback (`server/index.ts`)**:
  - Diagnosed exact API error: `404 NOT_FOUND` (`models/gemini-2.5-flash is no longer available to new users; use models/gemini-3.5-flash-lite`).
  - Defaulted live model to `gemini-3.5-flash-lite` with automatic 404 recovery if `.env` specifies a deprecated model (`activeGeminiModel` updates dynamically for `/api/health` and the UI pill).
  - Never swallows Gemini errors: both `/api/parse-mission` and `/api/explain-tradeoffs` return `ai_status: "live" | "fallback_error" | "offline"`, `model_used`, and `parse_error` (surfaced in `ControlRail` under `Analyze ->`).
- **Expanded 48-Material Verified Catalog (`src/data/materials.json`) & Engine (`src/engine/`)**:
  - Added verified `electrical_conductivity_ms_m` (MS/m) and `thermal_conductivity_w_mk` (W/m·K) to all 40 existing materials plus 8 new materials: `Copper C11000 (ETP)`, `Copper C10100 (OFHC)`, `Aluminum 1350-H19 (EC Grade)`, `Brass C26000`, `PTFE (Teflon)`, `Silicone Rubber (VMQ)`, `XLPE`, and `Alumina Ceramic (Al2O3 96%)` (`Ceramics` family).
  - Exposed `electrical_conductivity_ms_m` & `thermal_conductivity_w_mk` in `schema.ts`, `ashby.ts` (including `electrical_conductor`, `specific_conductivity`, `thermal_dissipation` presets; safe zero-numerator handling), `filter.ts` (`min_electrical_conductivity_ms_m`, `min_thermal_conductivity_w_mk`), `ControlRail.tsx` Technical mode, `AshbyParetoChart.tsx` (`Ceramics ✕` + tooltip), and `SlideOverDrawer.tsx`.
  - Added `min_ductility_pct: 1.0` to structural UAV presets (`components.json`) so brittle 0.1%-elongation monolithic ceramics don't rank over CFRP/G10 on UAV airframes.
- **Smarter Parser + Out-of-Scope Domain Guardrail**:
  - Updated Gemini system prompt and deterministic fallback for electrical conductors (`σ_e`, `≥ 10 MS/m`), cable jackets (`require_non_conductive` + ductility/thermal), and heatsinks (`k / ρ`, `≥ 80 W/m·K`).
  - Returns `domain_warning` for out-of-scope physics (optical glass, magnetic cores, acid tanks, biomedical/nuclear) rendered as a monochrome warning banner above the shortlist.
- **Verification**:
  - `npm run test:engine`: **10/10 passed** (including 230W wire conductor, 100W ESC heatsink, flexible cable jacket, Rotor Arm, Electronics Bay, 0/1 survivor, zero-variance TOPSIS).
  - Live `POST /api/parse-mission` (`"A wire for 230W charging cable"`): `ai_status: "live"`, `model_used: "gemini-3.5-flash-lite"`, `#1 Copper C11000`, `#2 Copper C10100`, `#3 Al 1350-H19`.
  - `npm run build` (`tsc --noEmit && vite build`): exited `0`.

## Key Decisions
- Keep `.env` model configurable (`GEMINI_MODEL=gemini-3.5-flash-lite` recommended in `.env.example`), with auto-recovery on 404 deprecation so user `.env` files with older defaults never silently break.
- Zero database; pure deterministic client-side math in `src/engine/`, strictly grounded AI in `server/index.ts`.

## Known Issues / Blockers
- Recommend updating `GEMINI_MODEL=gemini-3.5-flash-lite` in local `.env` (currently auto-recovers on first request after restart).

## Exact Next Step
- Test live queries directly in the browser at `http://localhost:5173` (e.g., `"A wire for 230W charging cable"`, `"Lightweight heatsink for 100W ESC"`, `"Optical glass lens"`).
