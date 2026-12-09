import { Flame, Gauge, Scale, Shield } from "lucide-react";
import type { CategoryLeaderEntry, CategoryTop3Summary } from "../engine";

interface CategoryTop3StripProps {
  categoryTop3: CategoryTop3Summary;
}

export function CategoryTop3Strip({ categoryTop3 }: CategoryTop3StripProps) {
  const cards: Array<{
    key: string;
    title: string;
    subtitle: string;
    icon: typeof Gauge;
    accent: string;
    entries: CategoryLeaderEntry[];
  }> = [
    {
      key: "stress",
      title: "Stress Limit",
      subtitle: `Yield Strength (${categoryTop3.stressLimit.unit})`,
      icon: Gauge,
      accent: "text-sky-400",
      entries: categoryTop3.stressLimit.entries,
    },
    {
      key: "ductility",
      title: "Ductility / Impact",
      subtitle: "Fracture Toughness K_Ic & Elongation %",
      icon: Shield,
      accent: "text-emerald-400",
      entries: categoryTop3.ductilityImpact.entries,
    },
    {
      key: "stiffness",
      title: "Stiffness-to-Weight",
      subtitle: `Pure Ashby (${categoryTop3.stiffnessToWeight.unit})`,
      icon: Scale,
      accent: "text-amber-400",
      entries: categoryTop3.stiffnessToWeight.entries,
    },
    {
      key: "thermal",
      title: "Thermal Limit",
      subtitle: `Continuous Service Temp (${categoryTop3.thermalLimit.unit})`,
      icon: Flame,
      accent: "text-rose-400",
      entries: categoryTop3.thermalLimit.entries,
    },
  ];

  return (
    <section className="space-y-2.5">
      <div className="flex items-baseline justify-between">
        <h2 className="text-xs font-bold tracking-wider text-slate-200 uppercase">
          Independent Category Top 3 Leaders
        </h2>
        <span className="text-[11px] text-slate-500">
          Single-property extremes among passing candidates (independent of TOPSIS)
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.key}
              className="rounded border border-slate-800 bg-slate-900/80 p-3"
            >
              <div className="mb-2.5 flex items-center gap-2 border-b border-slate-800 pb-2">
                <Icon className={`h-4 w-4 ${card.accent}`} />
                <div>
                  <div className="text-xs font-bold text-slate-100">
                    {card.title}
                  </div>
                  <div className="font-mono-num text-[10px] text-slate-500">
                    {card.subtitle}
                  </div>
                </div>
              </div>

              {card.entries.length === 0 ? (
                <p className="text-[11px] text-slate-500">No passing materials.</p>
              ) : (
                <ol className="space-y-2">
                  {card.entries.map((item) => (
                    <li
                      key={item.materialId}
                      className="rounded border border-slate-800/80 bg-slate-950/70 px-2.5 py-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-num text-[10px] font-bold text-slate-400">
                              #{item.rank}
                            </span>
                            <span className="truncate text-[11px] font-semibold text-slate-200">
                              {item.materialName}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <span
                              className={`font-mono-num text-[11px] font-semibold ${card.accent}`}
                            >
                              {item.metricDisplay}
                            </span>
                            {item.secondaryDisplay && (
                              <span className="font-mono-num text-[10px] text-slate-500">
                                {item.secondaryDisplay}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
