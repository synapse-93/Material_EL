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
- **Obsidian Photonics / Porcelain Ice Full Redesign (`src/components/`, `src/App.tsx`, `src/index.css`, `index.html`)**:
  - Replaced the old beige/safety-orange sidebar layout with a completely new **Obsidian Photonics** dark-first palette (`#060911` sapphire void, `#0C1220` slate surfaces, `#22D3EE` electric cyan primary accent, `#F59E0B` amber Pareto/load signal, `#10B981`/`#F43F5E` safety semantics) plus **Porcelain Ice** light mode (`#F4F7FB` + `#0284C7` cobalt) and `Outfit` + italic `Instrument Serif` + `Inter` + `JetBrains Mono` typography.
  - Added full-bleed interactive **Landing Page** (`LandingPage.tsx` + `HeroShowcaseCanvas.tsx`) featuring a live mouse-parallax 3D WebGL Von Mises torus-knot stress manifold, direct hero AI prompt bar, 4 clickable structural duel launchers, direct `.STL/.OBJ` upload, and clean architectural ledger.
  - Redesigned Studio UX with zero redundant controls: minimal 56px header with `3D Stress Lab` | `Rankings & Pareto` workspace switcher, single `Upload 3D Mesh` button, full-width `Mission Command Bar` + collapsible 3-column `Filters & Weights` panel + live Top-3 Winners Ribbon, enlarged 3D Hex8 FEA chambers (`380px`/`460px`), unified CAD dock, and clean re-themed Shortlist, Pareto Map, Briefing, and SlideOverDrawer.
  - Upgraded all 7 procedural 3D demo CAD meshes (`mesh-utils.ts`) with chamfered bevels, 6-bolt ANSI pipe flanges + weld necks, 4-bolt CNC rotor root/motor flanges, bearing boss firewall mount, filleted wide-flange I-beam, and ring-tongue crimped terminal lugs on the 230W cable; upgraded `CadStressViewport` and `HeroShowcaseCanvas` with `RoomEnvironment` PMREM studio reflections, `MeshPhysicalMaterial` clearcoat, and soft contact shadows.
  - Added live Matthiessen temperature-dependent electrical conductivity $\sigma_e(T) = \sigma_0 / [1 + \alpha(T - 20)]$ (`fea-mechanics.ts`) with a live `σ_e(T)` vs. Temperature chart & Bay A/B thermal-electrical telemetry panel in the 3D Stress Lab.
  - Branded all user-facing AI surfaces cleanly as **AeroMat AI** (zero third-party LLM names exposed in UI or API health/model labels).
- **Verification**: All 17 automated tests in `scripts/test-engine.ts` pass; `tsc --noEmit && vite build` exits `0`.

## Key Decisions
- Kept pure React + Vite + TypeScript + Express + Vanilla Three.js (no Next.js, no database, no `@react-three/fiber`).
- Replaced the beige/orange test-rig theme and permanent 300px sidebar with the Obsidian Photonics / Porcelain Ice spatial studio + dedicated interactive Landing Page.
- Decoupled Vercel `api/*.ts` -> `server/handlers.ts` -> `src/engine/schema.js` (pure Zod + `@google/genai` only) for clean Node.js ESM execution on Vercel.
- Restricted `vite.config.ts` `manualChunks` to standalone `three` only to prevent Rollup circular chunk initialization crashes with React/Recharts in production.

## Known Issues / Blockers
- None blocking. Live Gemini 3.5 API verified working both locally and on Vercel (`material-el.vercel.app`).

## Exact Next Step
- Ready to test live on `https://material-el.vercel.app` (pushed to `origin/main`) or locally via `npm run dev`.
