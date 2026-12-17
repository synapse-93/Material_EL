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
- **AI API Boundary (`server/index.ts`)**:
  - `import "dotenv/config"` at line 1, 2500ms timeout guard, automatic `gemini-2.5-flash` → `gemini-3.5-flash-lite` 404 recovery, explicit `ai_status` (`live | fallback_error | offline`) & `parse_error`, `suggested_geometry` routing, and deterministic offline fallback.
- **Tactile Aerospace Instrument UI (`src/components/`, `src/App.tsx`)**:
  - Header (`52px`): `AEROMAT // FEA MATERIALS LAB`, 4 Viva Presets (`01 Rotor Arm`, `02 Thermal Mount`, `03 Water Pipe`, `04 230W Cable`), primary `Upload .STL / .OBJ`, `Export .STL`, `Print Lab Report`.
  - Control Console (`300px`, sticky): NL Query + Web Speech API Voice Mic button, 3 Priority Modes (`Max Perf / Balanced / Low Cost`) + collapsible Advanced Weights, Hard Constraints.
  - Hero 3D FEA & Virtual UTM Lab: Dual-Bay Head-to-Head + Single Expanded views, click-to-pick Fixed Support / Load Vector raycasting, `Show FE Mesh` Hex8 wireframe overlay, `▶ RUN DESTRUCTIVE TEST` 60 FPS auto-ramper, coupled $\sigma\text{–}\varepsilon$ oscilloscope, analytical verification check, memoized Ranked Shortlist & Ashby/Pareto chart, shared `SlideOverDrawer`, and 1-page `@media print` Lab Report.
- **Verification**: All 17 automated tests in `scripts/test-engine.ts` pass (including Hex8 cantilever benchmark & disconnected STL cleanup). Fixed production blank-screen circular chunk bug (`recharts -> vendor -> recharts`) in `vite.config.ts` and verified clean production rendering via `vite preview`.

## Key Decisions
- Kept pure React + Vite + TypeScript + Express + Vanilla Three.js (no Next.js, no database, no `@react-three/fiber`).
- Separated linear-elastic base Hex8 solve (off-thread Web Worker) from Load/Temp scaling (synchronous 60 FPS main thread) so dragging Virtual UTM sliders has zero solver latency.
- Preserved `#F2F1EC` anodized-stone instrument chassis + `#0F1114` matte-obsidian 3D stress chambers + `#FF4D00` Safety Orange accent (`.impeccable/config.json` narrow ignore on `index.html`).
- Restricted `vite.config.ts` `manualChunks` to standalone `three` only to prevent Rollup circular chunk initialization crashes with React/Recharts in production.

## Known Issues / Blockers
- Vercel static deploy (`material-el.vercel.app`) needs a git commit + push to pick up the `vite.config.ts` fix; `/api/*` Express endpoints (`server/index.ts`) are not yet wrapped as Vercel Functions for cloud AI routes.
- Gemini free-tier endpoints may occasionally return transient `503 UNAVAILABLE`; handled transparently via `ai_status: "fallback_error"` + deterministic fallback without blocking UI.

## Exact Next Step
- Commit & push `vite.config.ts` to trigger Vercel redeploy (and optionally add Vercel `api/` wrappers if live Gemini API routes are desired on `material-el.vercel.app`).
