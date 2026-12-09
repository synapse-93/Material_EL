# AGENTS.md — Universal Agent Operating Rules

Tool- and model-agnostic rules for any AI coding agent working in this repository.

## 1. Session Start Protocol
Before proposing edits or modifying any file:
1. Read `AGENTS.md` (invariants and standards).
2. Read `ARCHITECTURE.md` (folder structure, TypeScript contracts, data flow, API schemas).
3. Read `CONTEXT.md` (live phase state, decisions, blockers, exact next step).
4. Do not read full raw CSV datasets into context; inspect headers/samples via scripts only.

## 2. Non-Negotiable Engineering Invariants
- **Math vs. AI Separation**: All screening, Ashby indices ($E^{1/2}/\rho$, $E^{1/3}/\rho$, $K_{Ic}/\rho$, $\sigma_y/\rho$), vector-normalized TOPSIS ranking, and Pareto frontier math live strictly in pure deterministic TypeScript (`src/lib/engine.ts`).
- **Exact Verified Units Only**: All static property data (`src/data/materials.json`, `src/data/components.json`) uses verified SI/INR engineering numbers with explicit `source_ref` attribution. Never estimate or alter properties at runtime.
- **Zero Hallucinated Specs**: LLM routes (`src/app/api/parse-mission`, `src/app/api/explain-tradeoffs`) handle only (a) plain-English mission-to-constraints JSON parsing and (b) grounded trade-off narrative derived strictly from deterministic engine JSON. The LLM must never invent, round away, or contradict numerical specs.
- **Graceful Offline Fallback**: Every AI route must fall back deterministically when `GEMINI_API_KEY` is missing, rate-limited, or unavailable—never crash demos.
- **Server-Only Secrets**: `GEMINI_API_KEY` is read exclusively from server environment variables (`.env.local`). Never expose keys to client bundles.

## 3. Code & UI Standards
- **TypeScript**: Strict mode (`strict: true`); zero `any`; pure, side-effect-free functions in `src/lib/`.
- **Validation**: Validate every API request and structured Gemini JSON response with Zod + flat JSON Schema (`responseMimeType: "application/json"`).
- **UI Craft**: High-contrast, minimal engineering-editorial / blueprint workbench aesthetic (`tabular-nums`, crisp hairline borders, zero generic AI gradient cards). Follow installed `impeccable` and `emil-design-eng` guidelines.
- **Cleanup**: Run a `deslop` pass after major milestones to remove dead code, redundant comments, and unused files.
- **Verification Gate**: Before closing any code phase, verify `npx tsx scripts/verify-engine.ts` and `npm run build` exit `0`.

## 4. Session End / Handoff Protocol
Before ending any session or completing a phase/milestone:
1. Update `CONTEXT.md` (`Current Phase`, `Completed`, `Key Decisions`, `Known Issues / Blockers`, `Exact Next Step`).
2. Keep `CONTEXT.md` strictly under **120 lines** to prevent context bloat across sessions.

---

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
