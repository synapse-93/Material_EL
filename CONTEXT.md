# CONTEXT.md — Live Session State

## Current Phase
- **Phase 4 Complete**: Full 3D Linear-Elastic Hex8 Voxel FEA Web Worker solver + arbitrary `.STL`/`.OBJ` upload + Virtual UTM Break-Test Lab + Tactile Aerospace Instrument UI + 49-material verified catalog + live Gemini API integration verified.

## Completed
- **Verified Catalog (`src/data/materials.json`)**: 49 materials across Composites (10), Metals (14), Polymers (18), Cores (6), and Ceramics (1), all with verified `poisson_ratio`, `electrical_conductivity_ms_m`, `thermal_conductivity_w_mk`, `known_pitfalls`, and `source_ref` (including Copper C11000/C10100, Al 1350-H19, Rigid PVC Schedule 40, PTFE, Silicone VMQ, XLPE, Alumina Ceramic).
- **Deterministic MCDA + Analytical Engine (`src/engine/`)**:
  - `schema.ts`, `filter.ts`, `ashby.ts`, `topsis.ts`, `pareto.ts`, `orchestrator.ts`: Strict Zod validation, zero-survivor relaxation suggestions, eval-free structured Ashby formulas, edge-case hardened TOPSIS, Pareto frontier.
  - `fea-mechanics.ts`: Closed-form Euler-Bernoulli, Barlow hoop stress (`pressurized_pipe`), ASTM D638 tensile coupon, I-beam, curved skid, firewall mount, and 230W cable Joule loss ($P = I^2 R$).
- **Real 3D Hex8 Voxel FEA Solver + Arbitrary Mesh Ingestion (`src/engine/`)**:
  - `mesh-utils.ts`: Universal `.STL`/`.OBJ` loader & normalizer, signed volume calculator, `.STL` exporter, plus 7 watertight procedural meshes (`rotor_arm`, `pressurized_pipe`, `motor_mount`, `landing_skid`, `i_beam`, `astm_dogbone`, `electrical_conductor`).
  - `hex8-solver.ts`: Pure 3D scanline parity voxelizer, 6-connected largest-component debris cleaner, exact 2×2×2 Gauss $24\times24$ Hex8 stiffness $[K_e(E,\nu)]$, matrix-free EbE-PCG solver, 3D Cauchy/Von Mises stress recovery, trilinear surface interpolation, and instant 60 FPS linear Load/Temp scaling.
  - `fea-worker.ts` & `fea-client.ts`: Dedicated ES module Web Worker with transferable buffers + LRU cache keyed by `(meshId, resolution, BCs, nu)`.
- **AI API Boundary (`server/handlers.ts`, `server/index.ts`, `api/*.ts`)**:
  - Shared framework-agnostic handlers (`handleHealth`, `handleParseMission`, `handleExplainTradeoffs`) powering both local Express (`server/index.ts`) and native Vercel Serverless Functions (`api/health.ts`, `api/parse-mission.ts`, `api/explain-tradeoffs.ts`), reading `GEMINI_API_KEY`/`GEMINI_MODEL` dynamically at runtime with 15s timeout guard, automatic 404 model fallback, and deterministic offline fallback.
- **Tactile Aerospace Instrument UI (`src/components/`, `src/App.tsx`, `src/index.css`)**:
  - Light + Dark Mode (`#F2F1EC` anodized stone / `#0C0E11` matte obsidian) with Sun/Moon header toggle, `localStorage` persistence, and zero-flash pre-paint init in `index.html`.
  - Uniform control heights (`h-8` header, `h-7` toolbars), orange-filled hardware sliders with fixed-width `tabular-nums` readouts, and full dark-mode parity across Control Console, 3D FEA Lab, Shortlist, Ashby/Pareto Chart, Briefing, and SlideOverDrawer.
  - Hardened 3D Hex8 simulation stability: mesh-ID-tagged worker solutions, smooth `tanh` deformation clamping with finite guards, deformed-vertex-locked failure beacon, `polygonOffset` anti-z-fighting, `useDeferredValue` table updates, decoupled oscilloscope curve memoization, debounced length scaling, and auto-pausing destructive test on manual Load drag.
- **Verification**: All 17 automated tests in `scripts/test-engine.ts` pass; `tsc --noEmit && vite build` exits `0` with zero circular chunk warnings; Vercel `api/*.ts` smoke tests return `200 OK`; live browser preview verified Light/Dark mode, smooth slider drags, destructive test auto-pause, and zero JS/WebGL errors.

## Key Decisions
- Kept pure React + Vite + TypeScript + Express + Vanilla Three.js (no Next.js, no database, no `@react-three/fiber`).
- Exposed `/api/health`, `/api/parse-mission`, and `/api/explain-tradeoffs` as native Vercel Web API Functions (`api/*.ts`) backed by `server/handlers.ts` so both `npm run dev` and Vercel production share one source of truth.
- Restricted `vite.config.ts` `manualChunks` to standalone `three` only to prevent Rollup circular chunk initialization crashes with React/Recharts in production.

## Known Issues / Blockers
- `GEMINI_API_KEY` in Vercel project settings currently shows `Needs Attention` and should be re-entered/updated in Vercel before testing live Gemini responses on `material-el.vercel.app` (deterministic fallback will still work seamlessly until then).

## Exact Next Step
- Commit & push these changes to `origin/main` so Vercel deploys the new `api/` endpoints, simulation stability fixes, UI polish, and dark mode.
