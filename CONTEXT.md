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
  - Shared framework-agnostic handlers (`handleHealth`, `handleParseMission`, `handleExplainTradeoffs`) decoupled from browser-only Three.js/Worker modules (imports only `src/engine/schema.js`), powering both local Express (`server/index.ts`) and native Vercel Serverless Functions (`api/*.ts`).
  - Upgraded Gemini 3.5 (`gemini-3.5-flash-lite`) first-principles Ashby prompting with `allowed_categories` screening, cost-normalized indices ($M = \sigma_y / C$) for budget/stationary queries vs. mass-normalized indices for weight-critical queries, and sharper trade-off explanations.
- **Tactile Aerospace Instrument UI (`src/components/`, `src/App.tsx`, `src/index.css`)**:
  - Light + Dark Mode (`#F2F1EC` anodized stone / `#0C0E11` matte obsidian) with Sun/Moon header toggle, `localStorage` persistence, and zero-flash pre-paint init in `index.html`.
  - Uniform control heights (`h-8` header, `h-7` toolbars), orange-filled hardware sliders with fixed-width `tabular-nums` readouts, and full dark-mode parity across all sections and drawers.
  - Hardened 3D Hex8 simulation & BC placement: undeformed-triangle raycast picking (immune to 25× deformation), live 3D cyan/orange hover target marker, deformed-vertex-locked load pad + force arrow + failure beacon, `Place Load` works anywhere even on `pressurized_pipe` (auto-switches from `internal_pressure` to point load), and nearest-node fallback preventing jump-to-opposite-end glitches.
- **Verification**: All 17 automated tests in `scripts/test-engine.ts` pass; live Gemini 3.5 test ranks PVC Schedule 40 #1 ($C_i = 0.936$, $M = \sigma_y / C$) for budget water pipe; `tsc --noEmit && vite build` exits `0`.

## Key Decisions
- Kept pure React + Vite + TypeScript + Express + Vanilla Three.js (no Next.js, no database, no `@react-three/fiber`).
- Decoupled Vercel `api/*.ts` -> `server/handlers.ts` -> `src/engine/schema.js` (pure Zod + `@google/genai` only) for clean Node.js ESM execution on Vercel.
- Restricted `vite.config.ts` `manualChunks` to standalone `three` only to prevent Rollup circular chunk initialization crashes with React/Recharts in production.

## Known Issues / Blockers
- None blocking. Live Gemini 3.5 API verified working both locally and on Vercel (`material-el.vercel.app`).

## Exact Next Step
- Push latest Gemini 3.5 general-ranking + 3D Place Support / Place Load fixes to `origin/main` for Vercel auto-deploy.
