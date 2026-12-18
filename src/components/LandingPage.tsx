import { useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  Cpu,
  Layers,
  Moon,
  Sparkles,
  Sun,
  Upload,
} from "lucide-react";
import { HeroShowcaseCanvas } from "./HeroShowcaseCanvas";
import type { VivaPresetId } from "./TopInstrumentHeader";

interface LandingPageProps {
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onEnterStudio: () => void;
  onLaunchQuery: (query: string) => void;
  onLaunchPreset: (presetId: VivaPresetId) => void;
  onUploadAndLaunch: (file: File) => void;
}

const FEATURED_DUELS: Array<{
  id: VivaPresetId;
  title: string;
  matchup: string;
  formula: string;
  condition: string;
  summary: string;
}> = [
  {
    id: "rotor_arm_demo",
    title: "Cantilever Rotor Boom",
    matchup: "CFRP Toray T700S vs. Industrial ABS",
    formula: "M = E^(1/2) / ρ",
    condition: "380 N bending · 25 °C",
    summary:
      "Compare stiffness-to-weight and tip deflection on a hollow multirotor arm under thrust load.",
  },
  {
    id: "thermal_mount_demo",
    title: "Thermal Firewall Mount",
    matchup: "Titanium Ti-6Al-4V vs. CFRP Epoxy",
    formula: "M = σ_y / ρ",
    condition: "320 N shear · 185 °C continuous",
    summary:
      "Watch thermoset epoxy soften past its 115 °C glass ceiling while Grade 5 Titanium stays rigid.",
  },
  {
    id: "water_pipe_demo",
    title: "Pressurized Water Pipe",
    matchup: "Rigid PVC Sch-40 vs. Aluminum 6061-T6",
    formula: "M = σ_y / C",
    condition: "52 bar hoop pressure · Budget gate",
    summary:
      "Balance internal hoop strength, corrosion safety, and cost-per-kilogram across plumbing candidates.",
  },
  {
    id: "cable_230w_demo",
    title: "230W Power Conductor",
    matchup: "Copper C11000 vs. Aluminum 1350-H19",
    formula: "M = σ_e",
    condition: "20 V / 11.5 A · Joule loss check",
    summary:
      "Screen out non-conductors and carbon composites automatically while quantifying I²R wire heating.",
  },
];

const QUICK_PROMPTS = [
  "Budget corrosion-free water pipe",
  "1.6m hexacopter carbon boom",
  "230W high-current charging wire",
  "Lightweight 250 °C motor bracket",
];

export function LandingPage({
  theme,
  onToggleTheme,
  onEnterStudio,
  onLaunchQuery,
  onLaunchPreset,
  onUploadAndLaunch,
}: LandingPageProps) {
  const [heroQuery, setHeroQuery] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = heroQuery.trim();
    if (q) {
      onLaunchQuery(q);
    } else {
      onEnterStudio();
    }
  };

  return (
    <div className="studio-backdrop min-h-screen text-[var(--ink-primary)]">
      {/* Minimal Floating Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between px-6 lg:px-10">
          <div className="flex items-center gap-3">
            <AeroMatLogoMark />
            <span className="font-display text-[17px] font-bold tracking-[-0.02em]">
              AeroMat
            </span>
          </div>

          <nav className="hidden items-center gap-8 text-[13.5px] font-medium text-[var(--ink-secondary)] md:flex">
            <a
              href="#scenarios"
              className="transition hover:text-[var(--ink-primary)]"
            >
              Scenarios
            </a>
            <a
              href="#architecture"
              className="transition hover:text-[var(--ink-primary)]"
            >
              Architecture
            </a>
            <button
              type="button"
              onClick={onEnterStudio}
              className="transition hover:text-[var(--ink-primary)]"
            >
              3D Stress Lab
            </button>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
              aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] active:scale-95"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={onEnterStudio}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] active:scale-[0.97] dark:text-[var(--accent-ink)]"
            >
              <span>Open Studio</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* HERO SECTION: Full-Bleed Asymmetric Interactive Stage */}
      <section className="relative overflow-hidden">
        <div className="mx-auto grid max-w-[1360px] grid-cols-1 items-center gap-10 px-6 pt-12 pb-16 lg:grid-cols-12 lg:gap-8 lg:px-10 lg:pt-16 lg:pb-24">
          {/* Left Editorial + Interactive Prompt Column */}
          <div className="space-y-7 lg:col-span-7">
            <h1 className="font-display text-[44px] leading-[1.03] font-bold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[58px] lg:text-[68px]">
              Materials science,{" "}
              <span className="font-serif-accent font-normal italic text-[var(--accent)]">
                simulated
              </span>{" "}
              before you build.
            </h1>

            <p className="max-w-[54ch] text-[16px] leading-[1.65] text-[var(--ink-secondary)] sm:text-[17.5px]">
              Describe any engineering part in plain English or upload a 3D{" "}
              <span className="font-mono-num text-[14.5px] text-[var(--ink-primary)]">
                .STL / .OBJ
              </span>{" "}
              mesh. Deterministic Ashby + TOPSIS screening pairs with a live
              browser-native 3D Hex8 finite-element solver—zero guesswork, zero
              hallucinated specs.
            </p>

            {/* Interactive Live Prompt Bar */}
            <form
              onSubmit={handleSubmit}
              className="max-w-[620px] space-y-3"
            >
              <div className="flex flex-col gap-2 rounded-[14px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.35)] transition focus-within:border-[var(--accent)] sm:flex-row sm:items-center">
                <div className="flex flex-1 items-center gap-2.5 pl-2.5">
                  <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                  <input
                    type="text"
                    value={heroQuery}
                    onChange={(e) => setHeroQuery(e.target.value)}
                    placeholder="Ask anything — e.g. Budget water pipe, 185°C motor mount..."
                    className="h-10 w-full bg-transparent text-[14.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-[10px] bg-[var(--accent)] px-5 text-[13.5px] font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] active:scale-[0.98]"
                >
                  <span>Analyze &amp; Simulate</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

              {/* Quick Clickable Prompts */}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span className="text-[12px] text-[var(--ink-muted)]">Try:</span>
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => onLaunchQuery(prompt)}
                    className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 px-3 py-1 text-[12px] font-medium text-[var(--ink-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--ink-primary)] active:scale-[0.97]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </form>

            {/* Direct CAD Mesh Upload + Honest Spec Ledger */}
            <div className="flex flex-wrap items-center gap-5 pt-2">
              <input
                ref={fileRef}
                type="file"
                accept=".stl,.obj"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    onUploadAndLaunch(f);
                    e.target.value = "";
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-[var(--ink-primary)] underline decoration-[var(--accent)]/60 underline-offset-4 transition hover:decoration-[var(--accent)]"
              >
                <Upload className="h-4 w-4 text-[var(--accent)]" />
                Upload your own .STL / .OBJ mesh
              </button>

              <span className="hidden h-4 w-px bg-[var(--border-strong)] sm:inline-block" />

              <div className="font-mono-num flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--ink-muted)]">
                <span>49 verified materials</span>
                <span>·</span>
                <span>2×2×2 Gauss Hex8 FEA</span>
                <span>·</span>
                <span>AeroMat AI</span>
              </div>
            </div>
          </div>

          {/* Right Live Interactive 3D WebGL Sculpture */}
          <div className="relative lg:col-span-5">
            <div className="relative aspect-square w-full max-w-[560px] mx-auto">
              {/* Subtle calibrated crosshair frame ticks */}
              <div className="pointer-events-none absolute inset-4 rounded-[20px] border border-[var(--border-hairline)]" />
              <HeroShowcaseCanvas />
              <div className="pointer-events-none absolute right-7 bottom-7 left-7 flex items-center justify-between font-mono-num text-[11px] text-[var(--ink-muted)]">
                <span className="inline-flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                  Von Mises Stress Manifold
                </span>
                <span>Move pointer to inspect</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: Interactive Engineering Duels */}
      <section
        id="scenarios"
        className="border-t border-[var(--border-hairline)] py-20 lg:py-24"
      >
        <div className="mx-auto max-w-[1360px] px-6 lg:px-10">
          <div className="mb-12 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-[580px] space-y-2.5">
              <h2 className="font-display text-[30px] leading-[1.1] font-bold tracking-[-0.025em] sm:text-[38px]">
                Start with a real structural duel.
              </h2>
              <p className="text-[15px] leading-[1.6] text-[var(--ink-secondary)]">
                Every preset loads a watertight 3D part, verified material pair,
                and real physical boundary conditions directly into the dual-bay
                Hex8 solver.
              </p>
            </div>
            <button
              type="button"
              onClick={onEnterStudio}
              className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--accent)] transition hover:gap-2.5"
            >
              <span>Explore full workbench</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {FEATURED_DUELS.map((duel) => (
              <button
                key={duel.id}
                type="button"
                onClick={() => onLaunchPreset(duel.id)}
                className="group flex flex-col justify-between rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-left transition duration-200 hover:border-[var(--accent)]/60 hover:bg-[var(--bg-elevated)] active:scale-[0.99]"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="font-display text-[20px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
                        {duel.title}
                      </h3>
                      <p className="mt-0.5 text-[13.5px] font-medium text-[var(--accent)]">
                        {duel.matchup}
                      </p>
                    </div>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] text-[var(--ink-secondary)] transition group-hover:border-[var(--accent)] group-hover:bg-[var(--accent)] group-hover:text-[var(--accent-ink)]">
                      <ArrowUpRight className="h-4 w-4" />
                    </span>
                  </div>

                  <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
                    {duel.summary}
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-4 font-mono-num text-[12px] text-[var(--ink-muted)]">
                  <span className="text-[var(--ink-primary)]">{duel.formula}</span>
                  <span>{duel.condition}</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 3: Deterministic Engine Architecture (Clean Editorial Ledger) */}
      <section
        id="architecture"
        className="border-t border-[var(--border-hairline)] py-20 lg:py-24"
      >
        <div className="mx-auto max-w-[1360px] px-6 lg:px-10">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              <h2 className="font-display text-[30px] leading-[1.1] font-bold tracking-[-0.025em] sm:text-[38px]">
                AI interprets intent.{" "}
                <span className="font-serif-accent font-normal italic text-[var(--accent)]">
                  Physics
                </span>{" "}
                does the math.
              </h2>
              <p className="max-w-[44ch] text-[15px] leading-[1.65] text-[var(--ink-secondary)]">
                Most AI tools hallucinate material properties. AeroMat strictly
                separates language understanding from computation—every score,
                deflection, and safety factor is solved deterministically.
              </p>
            </div>

            <div className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)] lg:col-span-7">
              <ArchitectureRow
                icon={<Cpu className="h-5 w-5 text-[var(--accent)]" />}
                title="First-Principles Query Translation"
                detail="AeroMat AI translates plain-English briefs into structured Ashby indices (mass-normalized or cost-normalized), family screening gates, and weight vectors validated by strict schemas."
              />
              <ArchitectureRow
                icon={<Layers className="h-5 w-5 text-[var(--accent)]" />}
                title="49-Material Ashby, TOPSIS & Pareto Engine"
                detail="Hard constraints eliminate infeasible alloys and polymers transparently before vector-normalized TOPSIS ranking and 2D Cost vs. Performance Pareto mapping."
              />
              <ArchitectureRow
                icon={<Box className="h-5 w-5 text-[var(--accent)]" />}
                title="Browser-Native 3D Hex8 Finite-Element Solver"
                detail="Upload any .STL or .OBJ mesh. An off-thread Web Worker voxelizes the solid, solves the 24×24 Hex8 stiffness matrix via EbE-PCG, and scales stress and thermal derating at 60 FPS."
              />
            </div>
          </div>
        </div>
      </section>

      {/* Closing Launch Footer */}
      <footer className="border-t border-[var(--border-hairline)] py-14">
        <div className="mx-auto flex max-w-[1360px] flex-col items-start justify-between gap-6 px-6 sm:flex-row sm:items-center lg:px-10">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <AeroMatLogoMark />
              <span className="font-display text-[16px] font-bold">AeroMat</span>
            </div>
            <p className="text-[13px] text-[var(--ink-muted)]">
              Computational Materials Selection &amp; 3D Hex8 FEA Workbench
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 text-[13px] font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] active:scale-[0.98]"
            >
              <Upload className="h-4 w-4 text-[var(--accent)]" />
              Upload .STL / .OBJ
            </button>
            <button
              type="button"
              onClick={onEnterStudio}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--accent)] px-6 text-[13px] font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] active:scale-[0.98]"
            >
              <span>Launch Studio</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

function ArchitectureRow({
  icon,
  title,
  detail,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
}) {
  return (
    <div className="flex items-start gap-4 py-6">
      <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--accent-soft)]">
        {icon}
      </div>
      <div className="space-y-1">
        <h3 className="font-display text-[17px] font-semibold text-[var(--ink-primary)]">
          {title}
        </h3>
        <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
          {detail}
        </p>
      </div>
    </div>
  );
}

export function AeroMatLogoMark() {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="1.5"
        y="1.5"
        width="25"
        height="25"
        rx="7"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="1.5"
      />
      <path
        d="M14 6L21.5 19.5H6.5L14 6Z"
        stroke="var(--accent)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="14" cy="15.5" r="2.2" fill="var(--accent)" />
    </svg>
  );
}
