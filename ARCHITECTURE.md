# ARCHITECTURE.md — Static System Blueprint

AI-Assisted UAV Materials Selection Tool (**Next.js App Router · TypeScript · Tailwind CSS · Recharts · `@google/genai`**).

## 1. Target Directory Layout

```text
.
├── AGENTS.md                         # Universal session rules & invariants
├── ARCHITECTURE.md                   # Static blueprint, interfaces & API contracts
├── CONTEXT.md                        # Live session state (< 120 lines)
├── README.md                         # Human quickstart & verification commands
├── reference/                        # Curated source CSVs/PDFs (read-only evidence)
├── scripts/
│   ├── build_dataset.py              # Optional ETL from raw archives -> src/data/
│   └── verify-engine.ts              # Deterministic engine unit/invariant assertions
└── src/
    ├── data/
    │   ├── materials.json            # 35-45 verified UAV materials (SI + INR/kg)
    │   └── components.json           # 5 UAV component profiles + Ashby modes + defaults
    ├── lib/
    │   ├── engine.ts                 # Pure deterministic Filter, Ashby, TOPSIS, Pareto
    │   └── schemas.ts                # Shared Zod & flat Gemini JSON schemas
    ├── components/
    │   ├── ControlPanel.tsx          # Simple Mode (AI brief + chips) & Advanced Mode
    │   ├── VerdictBar.tsx            # Passing/Disqualified counts + rejection drawer
    │   ├── TopWinnersSection.tsx     # Overall Top 3 cards + Grounded AI Briefing
    │   ├── CategoryTop3Strip.tsx     # Independent single-property Top 3 leaders
    │   └── AshbyParetoChart.tsx      # Recharts 2D Cost vs. Ashby Pareto scatter plot
    └── app/
        ├── layout.tsx                # Root layout & typography (IBM Plex Sans / Mono)
        ├── page.tsx                  # Single-screen Engineering Workbench
        └── api/
            ├── parse-mission/route.ts      # NL mission brief -> constraints & weights
            └── explain-tradeoffs/route.ts  # Grounded narrative from engine JSON only
```

## 2. Core TypeScript Interfaces (`src/lib/engine.ts`)

```ts
export type MaterialCategory = "Composites" | "Metals" | "Polymers" | "Cores";

export type AshbyMode =
  | "beam_stiffness"    // E^(1/2) / rho
  | "plate_stiffness"   // E^(1/3) / rho
  | "impact_toughness"  // K_Ic / rho
  | "specific_strength";// sigma_y / rho

export type ComponentId =
  | "rotor_arm"
  | "fuselage_frame"
  | "landing_skid"
  | "electronics_bay"
  | "motor_mount";

export interface Material {
  id: string;
  name: string;
  category: MaterialCategory;
  source_ref: string;
  density_g_cm3: number;
  youngs_modulus_gpa: number;
  yield_strength_mpa: number;
  elongation_at_break_pct: number;
  fracture_toughness_mpa_m05: number;
  max_service_temp_c: number;
  melting_or_tg_c: number;
  is_electrically_conductive: boolean;
  cost_inr_per_kg: number;
  processes: string[];
  machinability_1_to_5: number;
  known_pitfalls: string[];           // 2-3 real engineering caveats
  uav_use_cases: string[];
}

export interface HardConstraints {
  require_non_conductive?: boolean;
  min_yield_strength_mpa?: number;
  min_youngs_modulus_gpa?: number;
  min_ductility_pct?: number;
  min_fracture_toughness_mpa_m05?: number;
  max_density_g_cm3?: number;
  max_cost_inr_per_kg?: number;
  min_service_temp_c?: number;
  allowed_processes?: string[];
  allowed_categories?: MaterialCategory[];
}

export interface PriorityWeights {
  ashby_index: number;      // Benefit (maximize)
  cost: number;             // Cost    (minimize)
  temp_resistance: number;  // Benefit (maximize)
  machinability: number;    // Benefit (maximize)
}                           // Normalized to sum === 1.0

export interface UAVComponent {
  id: ComponentId;
  name: string;
  description: string;
  ashby_mode: AshbyMode;
  ashby_formula_label: string;
  ashby_unit: string;
  default_hard_constraints: HardConstraints;
  default_weights: PriorityWeights;
}

export interface DisqualifiedMaterial {
  material: Material;
  reasons: string[];        // Exhaustive human-readable failure diagnostics
}

export interface RankedMaterial {
  material: Material;
  rank: number;             // 1-based TOPSIS rank
  ashbyIndex: number;       // Exact component physics index
  topsisScore: number;      // Closeness coefficient C_i in [0, 1]
  distanceToIdealBest: number;   // S_i+
  distanceToIdealWorst: number;  // S_i-
  isParetoOptimal: boolean;      // Non-dominated on min(cost), max(ashbyIndex)
}
```

## 3. End-to-End Data Flow

```text
  [User Input: Simple Mode Brief / Chips  OR  Advanced Mode Bounds & Sliders]
                     |
                     | (optional: Simple Mode "Analyze Mission")
                     v
        POST /api/parse-mission  --->  Structured JSON (component, constraints, weights)
                     |                 [Gemini JSON Schema + Zod | Deterministic Fallback]
                     v
  +---------------------------------------------------------------------------+
  | DETERMINISTIC PHYSICS & MCDA ENGINE  (src/lib/engine.ts — Client/Pure TS) |
  |                                                                           |
  |  src/data/materials.json + components.json                                |
  |        |                                                                  |
  |        +--> 1. filterCandidates(materials, constraints)                   |
  |        |         |--> disqualified[] (explicit reasons) ----------------+ |
  |        |         +--> passed[]                                          | |
  |        |                 |                                              | |
  |        +--> 2. computeAshbyIndex(material, ashby_mode)                  | |
  |        |                 |                                              | |
  |        +--> 3. rankWithTOPSIS(passed, weights, ashby_mode)              | |
  |        |                 |  (vector norm -> weighted -> A+/A- -> C_i)   | |
  |        +--> 4. computeParetoFrontier(ranked)                            | |
  |        |                 |  (min cost_inr_per_kg, max ashbyIndex)       | |
  |        +--> 5. computeCategoryTop3(passed, ashby_mode)                  | |
  +--------------------------|----------------------------------------------|-+
                             |                                              |
                             v                                              v
              [Workbench UI: Verdict Bar, Top 3 Cards, Category Strip, Recharts 2D Map]
                             |
                             | (debounced, sends deterministic JSON only)
                             v
        POST /api/explain-tradeoffs  --->  Grounded Trade-Off Briefing JSON
                                           [Zero hallucinated numbers | Fallback]
```

## 4. API Contracts (`src/app/api/`)

### `POST /api/parse-mission`
- **Request**:
```json
{
  "brief": "5kg survey quadcopter avionics bay with GPS, under 2000 INR/kg, CNC routed",
  "selected_chips": ["GPS / RF Safe", "College Workshop / Low Budget"],
  "current_component_id": "rotor_arm"
}
```
- **Response (`200 OK`)**:
```json
{
  "component_id": "electronics_bay",
  "hard_constraints": {
    "require_non_conductive": true,
    "min_yield_strength_mpa": 40,
    "min_youngs_modulus_gpa": null,
    "min_ductility_pct": null,
    "min_fracture_toughness_mpa_m05": null,
    "max_density_g_cm3": null,
    "max_cost_inr_per_kg": 2000,
    "min_service_temp_c": 75,
    "allowed_processes": ["CNC Milling", "CNC Routing"]
  },
  "weights": {
    "ashby_index": 0.25,
    "cost": 0.35,
    "temp_resistance": 0.15,
    "machinability": 0.25
  },
  "reasoning": "Mapped to electronics_bay with RF-safe gate, ₹2,000/kg cap, and CNC routing.",
  "source": "gemini"
}
```
*(Fallback sets `"source": "deterministic-fallback"` when `GEMINI_API_KEY` is unset or API fails.)*

### `POST /api/explain-tradeoffs`
- **Request** *(deterministic engine output only — no raw user guesses)*:
```json
{
  "component_id": "rotor_arm",
  "component_name": "Rotor Arm / Boom",
  "ashby_formula_label": "M = E^(1/2) / ρ",
  "ashby_unit": "GPa^0.5 / (g/cm³)",
  "weights": { "ashby_index": 0.5, "cost": 0.25, "temp_resistance": 0.1, "machinability": 0.15 },
  "passed_count": 21,
  "disqualified_count": 19,
  "overall_top3": [
    {
      "rank": 1,
      "id": "cfrp_ud_t700",
      "name": "CFRP Roll-Wrapped Tube (Toray T700S/Epoxy)",
      "category": "Composites",
      "topsis_score": 0.6822,
      "ashby_index": 7.076,
      "is_pareto_optimal": true,
      "cost_inr_per_kg": 4800,
      "max_service_temp_c": 115,
      "machinability_1_to_5": 2.6,
      "known_pitfalls": ["Low BVID impact tolerance...", "Poor bolt-bearing strength..."]
    }
  ],
  "category_top3": {
    "stress_limit": [],
    "ductility_impact": [],
    "stiffness_to_weight": [],
    "thermal_limit": []
  },
  "disqualified_sample": [
    { "name": "Aluminum 6061-T6", "category": "Metals", "reasons": ["Electrically conductive..."] }
  ]
}
```
- **Response (`200 OK`)**:
```json
{
  "headline": "CFRP Roll-Wrapped Tube leads Rotor Arm (C_i = 0.682)",
  "winner_verdict": "Grounded summary citing only values present in request JSON.",
  "runner_up_comparison": "Why #1 outscored #2 and #3 under the active weight vector.",
  "pitfall_warnings": ["Direct caveats quoted from known_pitfalls of Top 3."],
  "disqualification_note": "Summary of key hard-constraint eliminations.",
  "category_insight": "Contrast between overall TOPSIS winner and single-property leaders.",
  "source": "gemini"
}
```
