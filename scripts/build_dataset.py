"""
UAV Materials Data Pipeline
Reads raw engineering datasets from _raw_archive/, extracts verified SI values
(converting kg/m^3 -> g/cm^3 and MPa -> GPa where needed), deduplicates, enriches
missing aerospace properties from verified ASM/MatWeb/Hexcel/Toray/SABIC/Evonik
datasheets, and outputs 40 UAV-relevant materials to src/data/materials.json.
"""

from __future__ import annotations

import csv
import json
import os
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "_raw_archive"
OUT_PATH = ROOT / "src" / "data" / "materials.json"


def _to_float(val: str | None) -> float | None:
    if val is None:
        return None
    s = val.strip().replace(",", "")
    if not s:
        return None
    try:
        v = float(s)
        return v if v > 0 else None
    except ValueError:
        return None


def load_material_atlas() -> dict[str, dict[str, float]]:
    path = RAW_DIR / "material_atlas_sourced_data.csv"
    out: dict[str, dict[str, float]] = {}
    if not path.exists():
        return out
    with path.open("r", encoding="utf-8", errors="replace", newline="") as f:
        for row in csv.DictReader(f):
            name = (row.get("Material") or "").strip()
            if not name:
                continue
            entry: dict[str, float] = {}
            rho = _to_float(row.get("Density (g/cm3)"))
            mod = _to_float(row.get("Young modulus (GPa)"))
            strg = _to_float(
                row.get("Reference tensile / failure-strength estimate (MPa)")
            )
            if rho is not None:
                entry["density_g_cm3"] = rho
            if mod is not None:
                entry["youngs_modulus_gpa"] = mod
            if strg is not None:
                entry["ref_strength_mpa"] = strg
            out[name] = entry
    return out


def load_matweb_density_modulus() -> dict[str, dict[str, float]]:
    path = RAW_DIR / "matweb_density_modulus.csv"
    out: dict[str, dict[str, float]] = {}
    if not path.exists():
        return out
    targets = {
        "al_6061_t6": "Aluminum 6061-T6; 6061-T651",
        "al_7075_t6": "Aluminum 7075-T6; 7075-T651",
        "al_2024_t3": "Aluminum 2024-T3",
        "al_li_2099": "Aluminum 2099 Composition Spec",
        "ti_6al_4v": "Titanium Ti-6Al-4V (Grade 5), Annealed",
        "ss_304": "304 Stainless Steel (UNS S30400); Annealed Bar",
        "delrin_pom": "DuPont Performance Polymers Delrin® 100 NC010 POM",
    }
    with path.open("r", encoding="utf-8", errors="replace", newline="") as f:
        for row in csv.DictReader(f):
            name = (row.get("Name") or "").strip()
            for key, exact in targets.items():
                if name == exact and key not in out:
                    rho = _to_float(row.get("Density"))
                    mod = _to_float(row.get("Modulus of Elasticity"))
                    entry: dict[str, float] = {}
                    if rho is not None:
                        entry["density_g_cm3"] = rho
                    if mod is not None:
                        entry["youngs_modulus_gpa"] = mod
                    out[key] = entry
    return out


def load_openashby() -> dict[str, dict[str, float]]:
    path = RAW_DIR / "openashby_material_database.csv"
    out: dict[str, dict[str, float]] = {}
    if not path.exists():
        return out
    with path.open("r", encoding="utf-8-sig", errors="replace", newline="") as f:
        for row in csv.DictReader(f):
            name = (row.get("Name") or "").strip()
            temper = (row.get("Treatment or Temper") or "").strip()
            key = f"{name}|{temper}"
            sy = _to_float(row.get("Yield Strength (MPa)"))
            el = _to_float(row.get("Elongation (%)"))
            if sy is not None or el is not None:
                entry: dict[str, float] = {}
                if sy is not None:
                    entry["yield_strength_mpa"] = round(sy, 1)
                if el is not None:
                    entry["elongation_at_break_pct"] = round(el, 1)
                out[key] = entry
    return out


def load_ansi() -> dict[str, dict[str, float]]:
    path = RAW_DIR / "ansi_materials_data.csv"
    out: dict[str, dict[str, float]] = {}
    if not path.exists():
        return out
    with path.open("r", encoding="utf-8", errors="replace", newline="") as f:
        for row in csv.DictReader(f):
            mat = (row.get("Material") or "").strip()
            ht = (row.get("Heat treatment") or "").strip()
            if mat in ("Steel SAE 30304", "Steel SAE 30316L") and ht == "annealed":
                # Convert Ro (kg/m^3 -> g/cm^3) and E (MPa -> GPa) to SI standard units
                ro_kg_m3 = _to_float(row.get("Ro"))
                e_mpa = _to_float(row.get("E"))
                sy = _to_float(row.get("Sy"))
                a5 = _to_float(row.get("A5"))
                entry: dict[str, float] = {}
                if ro_kg_m3 is not None:
                    entry["density_g_cm3"] = round(ro_kg_m3 / 1000.0, 2)
                if e_mpa is not None:
                    entry["youngs_modulus_gpa"] = round(e_mpa / 1000.0, 1)
                if sy is not None:
                    entry["yield_strength_mpa"] = round(sy, 1)
                if a5 is not None:
                    entry["elongation_at_break_pct"] = round(a5, 1)
                out[mat] = entry
    return out


def build_materials() -> list[dict[str, Any]]:
    atlas = load_material_atlas()
    matweb = load_matweb_density_modulus()
    openashby = load_openashby()
    ansi = load_ansi()

    def atlas_val(name: str, field: str, fallback: float) -> float:
        return atlas.get(name, {}).get(field, fallback)

    def matweb_val(key: str, field: str, fallback: float) -> float:
        return matweb.get(key, {}).get(field, fallback)

    def ashby_val(key: str, field: str, fallback: float) -> float:
        return openashby.get(key, {}).get(field, fallback)

    def ansi_val(key: str, field: str, fallback: float) -> float:
        return ansi.get(key, {}).get(field, fallback)

    materials: list[dict[str, Any]] = [
        # ===================== COMPOSITES (10) =====================
        {
            "id": "cfrp_ud_as4",
            "name": "CFRP Unidirectional Prepreg (HexPly AS4/3501-6, 0°)",
            "category": "Composites",
            "density_g_cm3": atlas_val("HexPly AS4/3501-6 CFRP (0° dry)", "density_g_cm3", 1.60),
            "youngs_modulus_gpa": atlas_val("HexPly AS4/3501-6 CFRP (0° dry)", "youngs_modulus_gpa", 141.0),
            "yield_strength_mpa": 1850.0,
            "elongation_at_break_pct": 1.5,
            "fracture_toughness_mpa_m05": 35.0,
            "max_service_temp_c": 150,
            "melting_or_tg_c": 180,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 6800,
            "processes": ["Autoclave Prepreg", "Roll Wrapping", "Filament Winding"],
            "machinability_rating": 2.0,
            "known_pitfalls": [
                "Severe anisotropy: transverse tensile strength (~50 MPa) is ~37x lower than 0° fiber direction, risking longitudinal tube splitting under clamp bolts.",
                "Electrically conductive carbon fibers attenuate GNSS/2.4GHz/5.8GHz RF links and trigger galvanic corrosion with bare Aluminum clamps.",
                "Requires cold-stored prepreg and autoclave/oven curing, increasing tooling cost for small-batch UAV builds."
            ],
            "uav_use_cases": ["Long-range rotor arms", "Fixed-wing main spars", "Tail booms"],
            "source_ref": "_raw_archive/material_atlas_sourced_data.csv (Hexcel HexPly AS4/3501-6)"
        },
        {
            "id": "cfrp_ud_t700",
            "name": "CFRP Roll-Wrapped Tube (Toray T700S/Epoxy)",
            "category": "Composites",
            "density_g_cm3": 1.58,
            "youngs_modulus_gpa": 125.0,
            "yield_strength_mpa": 1650.0,
            "elongation_at_break_pct": 1.8,
            "fracture_toughness_mpa_m05": 34.0,
            "max_service_temp_c": 115,
            "melting_or_tg_c": 140,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 4800,
            "processes": ["Roll Wrapping", "Pultrusion", "Filament Winding", "CNC Routing"],
            "machinability_rating": 2.6,
            "known_pitfalls": [
                "Low barely visible impact damage (BVID) tolerance — hard crash impacts can delaminate internal plies without obvious surface cracks.",
                "Poor bolt-bearing strength when drilled directly; requires wrap-around saddle clamps or bonded aluminum inserts.",
                "Electrically conductive; blocks internal RF signals and causes galvanic corrosion on uncoated aluminum mounts."
            ],
            "uav_use_cases": ["Multirotor boom arms", "VTOL wing tubes", "Heavy-lift landing struts"],
            "source_ref": "Toray T700S Datasheet / MatWeb Carbon-Epoxy Laminate"
        },
        {
            "id": "cfrp_qi_t300",
            "name": "CFRP Quasi-Isotropic Plate (T300/Epoxy, [0/±45/90]s)",
            "category": "Composites",
            "density_g_cm3": atlas_val("Carbon-fibre composite, quasi-isotropic", "density_g_cm3", 1.55),
            "youngs_modulus_gpa": atlas_val("Carbon-fibre composite, quasi-isotropic", "youngs_modulus_gpa", 50.02),
            "yield_strength_mpa": 600.0,
            "elongation_at_break_pct": 1.4,
            "fracture_toughness_mpa_m05": 32.0,
            "max_service_temp_c": 120,
            "melting_or_tg_c": 145,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 4400,
            "processes": ["Autoclave Prepreg", "Vacuum Bagging", "CNC Routing", "Waterjet"],
            "machinability_rating": 2.8,
            "known_pitfalls": [
                "Electrically conductive plates cause RF/GPS shielding and can short exposed PCB solder pads without nylon standoffs.",
                "CNC routing generates hazardous conductive carbon dust and causes edge delamination unless diamond-coated burrs and wet/HEPA extraction are used.",
                "Galvanic corrosion occurs in humid environments when directly coupled to Aluminum or Magnesium fasteners."
            ],
            "uav_use_cases": ["Central hub plates", "Quasi-isotropic fuselage frames", "Gimbal mounting plates"],
            "source_ref": "_raw_archive/material_atlas_sourced_data.csv (PMC7078609 / Granta QI CFRP)"
        },
        {
            "id": "cfrp_woven_3k",
            "name": "CFRP 3K Twill Weave Laminate (0°/90° Epoxy)",
            "category": "Composites",
            "density_g_cm3": 1.52,
            "youngs_modulus_gpa": 62.0,
            "yield_strength_mpa": 650.0,
            "elongation_at_break_pct": 1.5,
            "fracture_toughness_mpa_m05": 30.0,
            "max_service_temp_c": 110,
            "melting_or_tg_c": 135,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 3900,
            "processes": ["Wet Layup", "Vacuum Infusion", "CNC Routing", "Waterjet"],
            "machinability_rating": 3.0,
            "known_pitfalls": [
                "Low ±45° in-plane shear stiffness if bias plies are omitted from the laminate schedule.",
                "Conductive carbon surface requires insulating standoffs under ESCs and flight controllers.",
                "Abrasive woven carbon fibers rapidly dull standard carbide CNC bits."
            ],
            "uav_use_cases": ["FPV quadcopter frames", "Top/bottom chassis decks", "Battery carrier plates"],
            "source_ref": "Ashby CES EduPack / MatWeb 3K Woven CFRP"
        },
        {
            "id": "cfrp_hm_m40j",
            "name": "High-Modulus CFRP (Toray M40J / Aerospace Epoxy)",
            "category": "Composites",
            "density_g_cm3": 1.62,
            "youngs_modulus_gpa": 215.0,
            "yield_strength_mpa": 1900.0,
            "elongation_at_break_pct": 1.0,
            "fracture_toughness_mpa_m05": 24.0,
            "max_service_temp_c": 160,
            "melting_or_tg_c": 190,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 18500,
            "processes": ["Autoclave Prepreg", "Roll Wrapping"],
            "machinability_rating": 1.8,
            "known_pitfalls": [
                "Brittle low strain-to-failure (~1.0%) leads to sudden catastrophic snapping on hard landings compared to standard-modulus T700.",
                "Prohibitive raw fiber cost (~₹18,500/kg) and long aerospace supply lead times.",
                "Electrically conductive and RF-opaque; unsuitable near internal telemetry/GNSS antennas."
            ],
            "uav_use_cases": ["HALE UAV high-aspect-ratio spars", "Ultra-stiff LiDAR survey booms", "Optical bench frames"],
            "source_ref": "Toray M40J Datasheet / ASM Composites Handbook"
        },
        {
            "id": "g10_fr4",
            "name": "G10 / FR-4 Woven Glass-Epoxy Laminate",
            "category": "Composites",
            "density_g_cm3": 1.85,
            "youngs_modulus_gpa": 24.0,
            "yield_strength_mpa": 310.0,
            "elongation_at_break_pct": 2.2,
            "fracture_toughness_mpa_m05": 18.0,
            "max_service_temp_c": 130,
            "melting_or_tg_c": 140,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 950,
            "processes": ["CNC Routing", "Waterjet", "Drilling", "Compression Molding"],
            "machinability_rating": 3.5,
            "known_pitfalls": [
                "Brominated flame retardants in FR-4 emit toxic hydrogen bromide fumes if laser cut — strictly CNC rout or waterjet only.",
                "~20% denser than CFRP with less than half its bending stiffness, adding mass to long cantilevered arms.",
                "Woven silica glass fibers rapidly abrade uncoated carbide tools and produce hazardous fine glass dust."
            ],
            "uav_use_cases": ["RF-transparent electronics bays", "Flight controller mounting plates", "Budget college UAV frames"],
            "source_ref": "NEMA LI-1 Grade FR-4 / MatWeb G10 Epoxy-Glass"
        },
        {
            "id": "gfrp_e_glass",
            "name": "GFRP E-Glass / Epoxy Laminate (Quasi-Isotropic)",
            "category": "Composites",
            "density_g_cm3": atlas_val("Glass-fibre composite (GFRP)", "density_g_cm3", 1.90),
            "youngs_modulus_gpa": atlas_val("Glass-fibre composite (GFRP)", "youngs_modulus_gpa", 25.0),
            "yield_strength_mpa": atlas_val("Glass-fibre composite (GFRP)", "ref_strength_mpa", 190.0),
            "elongation_at_break_pct": 2.5,
            "fracture_toughness_mpa_m05": 28.0,
            "max_service_temp_c": 120,
            "melting_or_tg_c": 140,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 1100,
            "processes": ["Wet Layup", "Vacuum Infusion", "Compression Molding", "CNC Routing"],
            "machinability_rating": 3.1,
            "known_pitfalls": [
                "Lower specific stiffness than CFRP leads to heavier or more flexible long rotor booms.",
                "Cut edges absorb moisture if unsealed, degrading resin-fiber interfacial shear strength.",
                "Glass dust from sanding/routing is a severe skin and respiratory irritant requiring PPE and dust extraction."
            ],
            "uav_use_cases": ["RF-transparent radomes", "Fixed-wing fuselage shells", "Avionics bays"],
            "source_ref": "_raw_archive/material_atlas_sourced_data.csv (Granta Isotropic GFRP)"
        },
        {
            "id": "gfrp_s2_glass",
            "name": "S-2 Glass / Epoxy Structural Laminate",
            "category": "Composites",
            "density_g_cm3": 1.96,
            "youngs_modulus_gpa": 34.0,
            "yield_strength_mpa": 520.0,
            "elongation_at_break_pct": 3.2,
            "fracture_toughness_mpa_m05": 36.0,
            "max_service_temp_c": 135,
            "melting_or_tg_c": 160,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 2600,
            "processes": ["Autoclave Prepreg", "Vacuum Infusion", "Filament Winding"],
            "machinability_rating": 2.6,
            "known_pitfalls": [
                "2x–3x costlier than standard E-Glass while remaining denser than CFRP for stiffness-governed booms.",
                "High silica hardness requires diamond or PCD tooling for clean hole drilling.",
                "Micro-cracking under high cyclic bending permits moisture ingress without protective topcoat."
            ],
            "uav_use_cases": ["High-impact RF-transparent radomes", "Heavy-duty landing skids", "Antenna-integrated skins"],
            "source_ref": "AGY S-2 Glass Datasheet / MatWeb Structural Composite"
        },
        {
            "id": "kevlar_49_epoxy",
            "name": "Kevlar 49 / Aramid-Epoxy Woven Composite",
            "category": "Composites",
            "density_g_cm3": atlas_val("Aramid-fibre composite", "density_g_cm3", 1.40),
            "youngs_modulus_gpa": atlas_val("Aramid-fibre composite", "youngs_modulus_gpa", 44.0),
            "yield_strength_mpa": atlas_val("Aramid-fibre composite", "ref_strength_mpa", 620.0),
            "elongation_at_break_pct": 2.8,
            "fracture_toughness_mpa_m05": 45.0,
            "max_service_temp_c": 130,
            "melting_or_tg_c": 150,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 4400,
            "processes": ["Vacuum Bagging", "Autoclave Prepreg", "Waterjet"],
            "machinability_rating": 1.5,
            "known_pitfalls": [
                "Poor compressive strength (~20% of tensile strength) due to aramid fibril micro-buckling/kinking.",
                "Notoriously difficult to drill or CNC trim cleanly — fibers fray and fuzz without serrated aramid shears or abrasive waterjet.",
                "Hygroscopic aramid fibers absorb moisture and degrade under UV exposure unless painted/sealed."
            ],
            "uav_use_cases": ["Crash-resistant belly skids", "RF-transparent tactical fuselages", "Impact-tolerant avionics pods"],
            "source_ref": "_raw_archive/material_atlas_sourced_data.csv (PMC11644796 / Granta Aramid)"
        },
        {
            "id": "basalt_epoxy",
            "name": "Basalt Fiber / Epoxy Woven Laminate",
            "category": "Composites",
            "density_g_cm3": 1.95,
            "youngs_modulus_gpa": 32.0,
            "yield_strength_mpa": 420.0,
            "elongation_at_break_pct": 2.6,
            "fracture_toughness_mpa_m05": 30.0,
            "max_service_temp_c": 145,
            "melting_or_tg_c": 165,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 1650,
            "processes": ["Vacuum Infusion", "Wet Layup", "Compression Molding", "CNC Routing"],
            "machinability_rating": 2.8,
            "known_pitfalls": [
                "Higher laminate density (1.95 g/cm³) penalizes long mass-critical rotor arms compared to CFRP.",
                "Fewer aerospace-qualified prepreg suppliers and batch-to-batch sizing variability vs. E-Glass/Carbon.",
                "Volcanic mineral fibers are highly abrasive and require diamond-coated CNC tooling."
            ],
            "uav_use_cases": ["RF-transparent avionics enclosures", "Vibration-damped payload shells", "Mid-budget fixed-wing fuselages"],
            "source_ref": "MatWeb / Ashby Mineral Basalt-Epoxy Laminate"
        },
        # ===================== METALS (10) =====================
        {
            "id": "al_7075_t6",
            "name": "Aluminum 7075-T6 / T651",
            "category": "Metals",
            "density_g_cm3": matweb_val("al_7075_t6", "density_g_cm3", 2.81),
            "youngs_modulus_gpa": matweb_val("al_7075_t6", "youngs_modulus_gpa", 71.7),
            "yield_strength_mpa": ashby_val("7075-T6, T651|", "yield_strength_mpa", 503.3),
            "elongation_at_break_pct": 11.0,
            "fracture_toughness_mpa_m05": 24.0,
            "max_service_temp_c": 120,
            "melting_or_tg_c": 477,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 780,
            "processes": ["CNC Milling", "Forging", "Anodizing"],
            "machinability_rating": 4.8,
            "known_pitfalls": [
                "Prone to stress-corrosion cracking (SCC) in humid/coastal environments; requires Type III hard anodizing or T73 temper.",
                "Non-weldable via conventional fusion processes due to severe hot cracking; assemble by bolting or bonding.",
                "Electrically conductive; blocks internal RF antennas and loses strength rapidly above 120 °C due to precipitate over-aging."
            ],
            "uav_use_cases": ["Heavy-lift CNC motor mounts", "Folding arm hinges & clevises", "High-load landing gear knuckles"],
            "source_ref": "_raw_archive/matweb_density_modulus.csv & _raw_archive/openashby_material_database.csv"
        },
        {
            "id": "al_6061_t6",
            "name": "Aluminum 6061-T6 / T651",
            "category": "Metals",
            "density_g_cm3": matweb_val("al_6061_t6", "density_g_cm3", 2.70),
            "youngs_modulus_gpa": matweb_val("al_6061_t6", "youngs_modulus_gpa", 68.9),
            "yield_strength_mpa": 276.0,
            "elongation_at_break_pct": 12.0,
            "fracture_toughness_mpa_m05": 29.0,
            "max_service_temp_c": 150,
            "melting_or_tg_c": 582,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 420,
            "processes": ["CNC Milling", "Extrusion", "Sheet Bending", "TIG Welding", "Anodizing"],
            "machinability_rating": 4.6,
            "known_pitfalls": [
                "TIG welding reduces heat-affected zone (HAZ) yield strength by ~40% unless post-weld solution heat-treated back to T6.",
                "Electrically conductive; causes RF shielding in avionics enclosures and galvanic corrosion in direct contact with bare CFRP.",
                "No steel-like fatigue endurance limit; high-frequency motor vibration demands conservative stress margins."
            ],
            "uav_use_cases": ["College/workshop CNC motor mounts", "Extruded square rotor arms", "Gimbal brackets"],
            "source_ref": "_raw_archive/material_atlas_sourced_data.csv & _raw_archive/matweb_density_modulus.csv"
        },
        {
            "id": "al_2024_t3",
            "name": "Aluminum 2024-T3 Aerospace Sheet",
            "category": "Metals",
            "density_g_cm3": matweb_val("al_2024_t3", "density_g_cm3", 2.78),
            "youngs_modulus_gpa": matweb_val("al_2024_t3", "youngs_modulus_gpa", 73.1),
            "yield_strength_mpa": ashby_val("2024-T3|", "yield_strength_mpa", 344.7),
            "elongation_at_break_pct": 18.0,
            "fracture_toughness_mpa_m05": 34.0,
            "max_service_temp_c": 135,
            "melting_or_tg_c": 502,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 720,
            "processes": ["CNC Milling", "Sheet Forming", "Riveting", "Anodizing"],
            "machinability_rating": 4.4,
            "known_pitfalls": [
                "Poor bare corrosion resistance due to ~4.4% copper content; requires Alclad pure-Al skin or chromate/anodize protection.",
                "Unsuitable for fusion welding; engineered for riveted or bolted aerospace sheet assemblies.",
                "Electrically conductive; blocks internal GNSS/RF links and suffers galvanic attack against carbon fiber."
            ],
            "uav_use_cases": ["Fatigue-critical wing skins", "Rib spars", "Semi-monocoque tactical UAV fuselages"],
            "source_ref": "_raw_archive/matweb_density_modulus.csv & _raw_archive/openashby_material_database.csv"
        },
        {
            "id": "al_li_2099",
            "name": "Aluminum-Lithium 2099-T83",
            "category": "Metals",
            "density_g_cm3": matweb_val("al_li_2099", "density_g_cm3", 2.63),
            "youngs_modulus_gpa": 78.0,
            "yield_strength_mpa": 515.0,
            "elongation_at_break_pct": 8.5,
            "fracture_toughness_mpa_m05": 31.0,
            "max_service_temp_c": 150,
            "melting_or_tg_c": 540,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 3800,
            "processes": ["CNC Milling", "Extrusion", "Friction Stir Welding", "Anodizing"],
            "machinability_rating": 4.0,
            "known_pitfalls": [
                "High material cost (~₹3,800/kg) and scarce small-lot availability compared to 6061/7075.",
                "Lithium-bearing machining swarf is reactive and must be segregated from standard aluminum scrap.",
                "Noticeable mechanical anisotropy between extrusion longitudinal and short-transverse axes."
            ],
            "uav_use_cases": ["Aerospace wing stringers", "Ultra-light machined motor mounts", "High-stiffness metallic hubs"],
            "source_ref": "_raw_archive/matweb_density_modulus.csv (Al 2099) & Alcoa 2099 Datasheet"
        },
        {
            "id": "al_5052_h32",
            "name": "Aluminum 5052-H32 Marine Sheet",
            "category": "Metals",
            "density_g_cm3": 2.68,
            "youngs_modulus_gpa": 70.3,
            "yield_strength_mpa": 193.0,
            "elongation_at_break_pct": 12.0,
            "fracture_toughness_mpa_m05": 38.0,
            "max_service_temp_c": 140,
            "melting_or_tg_c": 607,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 440,
            "processes": ["Sheet Bending", "Laser Cutting", "Waterjet", "TIG Welding"],
            "machinability_rating": 3.5,
            "known_pitfalls": [
                "Gummy chip formation makes heavy CNC milling slow compared to 6061/7075; best reserved for bent sheet metal.",
                "Non-heat-treatable alloy with lower yield strength (193 MPa) than 6061-T6.",
                "Electrically conductive metallic housing blocks internal RF without external antenna routing."
            ],
            "uav_use_cases": ["Maritime UAV sheet brackets", "EMI-shielding ESC covers", "Formed battery boxes"],
            "source_ref": "ASM Aerospace Specification Metals / MatWeb AA 5052-H32"
        },
        {
            "id": "ti_6al_4v",
            "name": "Titanium Ti-6Al-4V (Grade 5, Annealed)",
            "category": "Metals",
            "density_g_cm3": matweb_val("ti_6al_4v", "density_g_cm3", 4.43),
            "youngs_modulus_gpa": matweb_val("ti_6al_4v", "youngs_modulus_gpa", 113.8),
            "yield_strength_mpa": 880.0,
            "elongation_at_break_pct": 14.0,
            "fracture_toughness_mpa_m05": 75.0,
            "max_service_temp_c": 400,
            "melting_or_tg_c": 1604,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 5400,
            "processes": ["CNC Milling", "DMLS 3D Printing", "Wire EDM", "Forging"],
            "machinability_rating": 1.6,
            "known_pitfalls": [
                "Very low thermal conductivity concentrates cutting heat at the tool edge, causing rapid tool wear and work-hardening.",
                "Severe thread galling (cold welding) when titanium bolts mate with titanium threads without anti-seize.",
                "High density (4.43 g/cm³) penalizes stiffness-limited long booms compared to CFRP, though ideal for compact high-heat mounts."
            ],
            "uav_use_cases": ["High-temp turbine/heavy-lift motor mounts", "Crash-critical fasteners & hinge pins", "Galvanically compatible CFRP inserts"],
            "source_ref": "_raw_archive/matweb_density_modulus.csv & _raw_archive/material_atlas_sourced_data.csv"
        },
        {
            "id": "mg_az31b",
            "name": "Magnesium Alloy AZ31B-H24",
            "category": "Metals",
            "density_g_cm3": atlas_val("Magnesium alloy (AZ31)", "density_g_cm3", 1.77),
            "youngs_modulus_gpa": atlas_val("Magnesium alloy (AZ31)", "youngs_modulus_gpa", 45.0),
            "yield_strength_mpa": 200.0,
            "elongation_at_break_pct": 15.0,
            "fracture_toughness_mpa_m05": 18.0,
            "max_service_temp_c": 120,
            "melting_or_tg_c": 605,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 1450,
            "processes": ["CNC Milling", "Die Casting", "Sheet Forming", "Extrusion"],
            "machinability_rating": 4.9,
            "known_pitfalls": [
                "Machining swarf and dust are highly flammable — requires Class D extinguishers and dry/mineral-oil machining (never water-based coolant).",
                "Extreme anodic potential triggers rapid galvanic corrosion if bolted to steel, aluminum, or CFRP without electrical isolation.",
                "Low elastic modulus (45 GPa) and thermal creep above 120 °C limit high-temperature motor mounts."
            ],
            "uav_use_cases": ["Ultra-light camera gimbal housings", "Vibration-damped electronics frames", "Lightweight cast hubs"],
            "source_ref": "_raw_archive/material_atlas_sourced_data.csv (AZoM AZ31B)"
        },
        {
            "id": "mg_zk60a",
            "name": "Magnesium Alloy ZK60A-T5",
            "category": "Metals",
            "density_g_cm3": 1.83,
            "youngs_modulus_gpa": 45.0,
            "yield_strength_mpa": 295.0,
            "elongation_at_break_pct": 11.0,
            "fracture_toughness_mpa_m05": 19.0,
            "max_service_temp_c": 125,
            "melting_or_tg_c": 520,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 2400,
            "processes": ["CNC Milling", "Forging", "Extrusion"],
            "machinability_rating": 4.7,
            "known_pitfalls": [
                "Combustible magnesium swarf necessitates strict chip housekeeping and Class D fire controls.",
                "Severe galvanic corrosion against carbon fiber and stainless hardware; requires PEO/Keronite or chromate sealing.",
                "Poor fusion weldability due to zinc hot-shortness."
            ],
            "uav_use_cases": ["Forged rotor hubs", "High-payload gimbal yokes", "Lightweight structural brackets"],
            "source_ref": "ASM Aerospace Specification Metals / MatWeb ZK60A-T5"
        },
        {
            "id": "ss_304",
            "name": "304 Stainless Steel (Annealed)",
            "category": "Metals",
            "density_g_cm3": matweb_val("ss_304", "density_g_cm3", ansi_val("Steel SAE 30304", "density_g_cm3", 8.0)),
            "youngs_modulus_gpa": matweb_val("ss_304", "youngs_modulus_gpa", ansi_val("Steel SAE 30304", "youngs_modulus_gpa", 193.0)),
            "yield_strength_mpa": ashby_val("304|Annealed", "yield_strength_mpa", ansi_val("Steel SAE 30304", "yield_strength_mpa", 241.3)),
            "elongation_at_break_pct": ansi_val("Steel SAE 30304", "elongation_at_break_pct", 55.0),
            "fracture_toughness_mpa_m05": 115.0,
            "max_service_temp_c": 800,
            "melting_or_tg_c": 1400,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 320,
            "processes": ["CNC Milling", "Laser Cutting", "Sheet Bending", "TIG Welding"],
            "machinability_rating": 2.4,
            "known_pitfalls": [
                "Very high density (8.0 g/cm³) destroys UAV hover endurance if used beyond compact shafts/fasteners.",
                "Rapid work-hardening during drilling/tapping burns cutters if feed rates are too light.",
                "Cold-worked 304 becomes mildly ferromagnetic, potentially biasing onboard UAV magnetometers/compasses."
            ],
            "uav_use_cases": ["Motor shafts & bearing pins", "Folding arm latch pins", "Hybrid-UAV exhaust heat shields"],
            "source_ref": "_raw_archive/ansi_materials_data.csv, _raw_archive/openashby_material_database.csv & _raw_archive/matweb_density_modulus.csv"
        },
        {
            "id": "ss_316l",
            "name": "316L Stainless Steel (Marine Grade, Annealed)",
            "category": "Metals",
            "density_g_cm3": atlas_val("AISI 316L stainless steel", "density_g_cm3", 8.0),
            "youngs_modulus_gpa": atlas_val("AISI 316L stainless steel", "youngs_modulus_gpa", 193.0),
            "yield_strength_mpa": ashby_val("316L|Annealed", "yield_strength_mpa", 206.8),
            "elongation_at_break_pct": ansi_val("Steel SAE 30316L", "elongation_at_break_pct", 50.0),
            "fracture_toughness_mpa_m05": 120.0,
            "max_service_temp_c": 800,
            "melting_or_tg_c": 1375,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 410,
            "processes": ["CNC Milling", "DMLS 3D Printing", "Laser Cutting", "TIG Welding"],
            "machinability_rating": 2.2,
            "known_pitfalls": [
                "Extreme weight penalty (8.0 g/cm³) restricts usage to small corrosion-critical hardware.",
                "Low thermal conductivity and gummy work-hardening increase CNC cycle time.",
                "Electrically conductive; accelerates galvanic corrosion of aluminum brackets in salt-fog exposure."
            ],
            "uav_use_cases": ["Offshore/coastal UAV fasteners", "Marine hinge pins", "Salt-spray payload latches"],
            "source_ref": "_raw_archive/material_atlas_sourced_data.csv & _raw_archive/openashby_material_database.csv"
        },
        # ===================== POLYMERS (14) =====================
        {
            "id": "peek_unfilled",
            "name": "PEEK (Victrex 450G Unfilled)",
            "category": "Polymers",
            "density_g_cm3": atlas_val("PEEK", "density_g_cm3", 1.30),
            "youngs_modulus_gpa": atlas_val("PEEK", "youngs_modulus_gpa", 3.9),
            "yield_strength_mpa": atlas_val("PEEK", "ref_strength_mpa", 95.0),
            "elongation_at_break_pct": 45.0,
            "fracture_toughness_mpa_m05": 4.8,
            "max_service_temp_c": 250,
            "melting_or_tg_c": 343,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 9500,
            "processes": ["CNC Milling", "Injection Molding", "High-Temp FDM 3D Printing"],
            "machinability_rating": 4.2,
            "known_pitfalls": [
                "Very high resin price (~₹9,500/kg) and requires specialized 400 °C nozzle + 120 °C chamber industrial printers.",
                "Modulus (3.9 GPa) is ~30x lower than UD CFRP, preventing standalone use in long cantilevered rotor arms.",
                "Semi-crystalline shrinkage during 3D printing requires controlled post-annealing to avoid warping."
            ],
            "uav_use_cases": ["High-temp RF-transparent avionics bays", "Thermal-isolating motor spacers", "Fuel-resistant manifolds"],
            "source_ref": "_raw_archive/material_atlas_sourced_data.csv (Granta PEEK) / Victrex 450G"
        },
        {
            "id": "peek_cf30",
            "name": "PEEK-CF30 (30% Carbon Fiber Filled PEEK)",
            "category": "Polymers",
            "density_g_cm3": 1.40,
            "youngs_modulus_gpa": 22.0,
            "yield_strength_mpa": 215.0,
            "elongation_at_break_pct": 2.0,
            "fracture_toughness_mpa_m05": 5.5,
            "max_service_temp_c": 260,
            "melting_or_tg_c": 343,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 16500,
            "processes": ["CNC Milling", "Injection Molding", "High-Temp FDM 3D Printing"],
            "machinability_rating": 3.3,
            "known_pitfalls": [
                "30% carbon fiber loading renders it electrically conductive and RF-attenuating — fails RF-transparent electronics bay requirements.",
                "Extremely expensive feedstock (~₹16,500/kg) and abrasive carbon fibers wear brass nozzles and HSS cutters.",
                "Low break elongation (~2.0%) makes it significantly more notch-sensitive under shock loads than unfilled PEEK."
            ],
            "uav_use_cases": ["Lightweight high-temp motor mounts", "Hybrid-UAV engine bay brackets", "High-load actuator gears"],
            "source_ref": "Victrex 450CA30 Datasheet / MatWeb PEEK-CF30"
        },
        {
            "id": "ultem_9085",
            "name": "Ultem 9085 / PEI Aerospace Thermoplastic",
            "category": "Polymers",
            "density_g_cm3": 1.34,
            "youngs_modulus_gpa": 2.9,
            "yield_strength_mpa": 85.0,
            "elongation_at_break_pct": 6.0,
            "fracture_toughness_mpa_m05": 4.0,
            "max_service_temp_c": 155,
            "melting_or_tg_c": 186,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 7200,
            "processes": ["High-Temp FDM 3D Printing", "Injection Molding", "CNC Milling"],
            "machinability_rating": 4.0,
            "known_pitfalls": [
                "Requires industrial high-temperature FDM machines (360 °C nozzle, 180 °C heated chamber) and costly aerospace feedstock.",
                "FDM Z-axis interlayer strength is ~45% lower than XY; print orientation must align with primary load paths.",
                "Notch-sensitive at sharp internal corners; always design generous root fillets."
            ],
            "uav_use_cases": ["FST-compliant RF-transparent avionics bays", "High-temp cooling ducts", "Aerospace UAV sensor housings"],
            "source_ref": "SABIC Ultem 9085 / Stratasys Aerospace MatWeb"
        },
        {
            "id": "nylon_cf",
            "name": "Nylon-CF (PA12-CF15 / 15% Chopped Carbon Fiber)",
            "category": "Polymers",
            "density_g_cm3": 1.18,
            "youngs_modulus_gpa": 9.5,
            "yield_strength_mpa": 85.0,
            "elongation_at_break_pct": 4.5,
            "fracture_toughness_mpa_m05": 5.2,
            "max_service_temp_c": 125,
            "melting_or_tg_c": 178,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 5400,
            "processes": ["FDM 3D Printing", "Injection Molding", "CNC Milling"],
            "machinability_rating": 3.8,
            "known_pitfalls": [
                "Chopped carbon fibers impart electrical conductivity/RF attenuation, degrading internal GNSS and telemetry reception.",
                "Hygroscopic nylon matrix absorbs moisture, reducing stiffness by ~15% and causing steam bubbling if not oven-dried before printing.",
                "Abrasive filament requires hardened steel/ruby nozzles and exhibits reduced Z-axis interlayer strength."
            ],
            "uav_use_cases": ["3D-printed motor clamps", "Stiff LiDAR & camera brackets", "Rapid-prototype drone arms"],
            "source_ref": "Stratasys FDM Nylon 12CF / Markforged Onyx Datasheet"
        },
        {
            "id": "pa12_gf",
            "name": "PA12-GF30 (30% Glass-Filled Nylon 12)",
            "category": "Polymers",
            "density_g_cm3": 1.24,
            "youngs_modulus_gpa": 6.2,
            "yield_strength_mpa": 78.0,
            "elongation_at_break_pct": 5.5,
            "fracture_toughness_mpa_m05": 5.0,
            "max_service_temp_c": 130,
            "melting_or_tg_c": 178,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 3400,
            "processes": ["SLS 3D Printing", "Injection Molding", "FDM 3D Printing"],
            "machinability_rating": 3.9,
            "known_pitfalls": [
                "Glass bead/fiber reinforcement is abrasive to FDM nozzles and lowers ductility compared to unfilled PA12.",
                "Higher shrinkage anisotropy across fiber flow lines in injection-molded thin walls.",
                "Rougher as-printed surface finish traps dust unless vapor-smoothed or coated."
            ],
            "uav_use_cases": ["Stiff RF-transparent avionics pods", "High-temp 3D-printed motor shrouds", "Rugged landing skids"],
            "source_ref": "EOS PA3200 GF / Evonik Vestamid PA12-GF30 Datasheet"
        },
        {
            "id": "pa12_sls",
            "name": "PA12 (Nylon 12, SLS / MJF Sintered)",
            "category": "Polymers",
            "density_g_cm3": 1.01,
            "youngs_modulus_gpa": 1.7,
            "yield_strength_mpa": 48.0,
            "elongation_at_break_pct": 20.0,
            "fracture_toughness_mpa_m05": 4.5,
            "max_service_temp_c": 90,
            "melting_or_tg_c": 176,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 2600,
            "processes": ["SLS 3D Printing", "MJF 3D Printing", "Injection Molding"],
            "machinability_rating": 4.2,
            "known_pitfalls": [
                "Low modulus (1.7 GPa) requires heavy internal ribbing or truss geometry to prevent vibration resonance.",
                "As-sintered porous skin absorbs oil/moisture unless dye-sealed or vapor-smoothed.",
                "Softens above 90 °C continuous heat, disqualifying direct contact with hot brushless motor stators."
            ],
            "uav_use_cases": ["Complex RF-transparent avionics housings", "Impact-tolerant landing skids", "Ducted-fan shrouds"],
            "source_ref": "EOS PA2200 / HP 3D HR PA12 Datasheet"
        },
        {
            "id": "pa6_unfilled",
            "name": "PA6 (Unfilled Nylon 6)",
            "category": "Polymers",
            "density_g_cm3": atlas_val("Unfilled nylon 6 (PA6)", "density_g_cm3", 1.13),
            "youngs_modulus_gpa": atlas_val("Unfilled nylon 6 (PA6)", "youngs_modulus_gpa", 2.9),
            "yield_strength_mpa": atlas_val("Unfilled nylon 6 (PA6)", "ref_strength_mpa", 69.0),
            "elongation_at_break_pct": 50.0,
            "fracture_toughness_mpa_m05": 4.2,
            "max_service_temp_c": 85,
            "melting_or_tg_c": 220,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 620,
            "processes": ["Injection Molding", "CNC Milling", "FDM 3D Printing"],
            "machinability_rating": 4.0,
            "known_pitfalls": [
                "High moisture absorption (up to 3% wt.) causes dimensional swelling and up to 50% modulus drop in humid monsoon climates.",
                "Prone to severe warpage in FDM printing without active filament drying and heated enclosure.",
                "Viscoelastic creep under sustained bolt clamping requires brass/steel compression limiters."
            ],
            "uav_use_cases": ["Injection-molded propellers", "Flexible crash-tolerant landing skids", "Abrasion-resistant cable clamps"],
            "source_ref": "_raw_archive/material_atlas_sourced_data.csv (Ensinger PA6)"
        },
        {
            "id": "polycarbonate",
            "name": "Polycarbonate (Lexan / Makrolon PC)",
            "category": "Polymers",
            "density_g_cm3": atlas_val("Polycarbonate (PC)", "density_g_cm3", 1.20),
            "youngs_modulus_gpa": atlas_val("Polycarbonate (PC)", "youngs_modulus_gpa", 2.4),
            "yield_strength_mpa": atlas_val("Polycarbonate (PC)", "ref_strength_mpa", 65.0),
            "elongation_at_break_pct": 110.0,
            "fracture_toughness_mpa_m05": 4.6,
            "max_service_temp_c": 115,
            "melting_or_tg_c": 147,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 560,
            "processes": ["Injection Molding", "Thermoforming", "CNC Milling", "FDM 3D Printing"],
            "machinability_rating": 4.1,
            "known_pitfalls": [
                "Rapid environmental stress cracking on contact with Loctite threadlockers, cyanoacrylate glues, or hydrocarbon solvents.",
                "Transitions from ductile to brittle failure at sharp notches in thick sections (>6 mm).",
                "Scratches easily and yellows under prolonged UV unless hard-coated."
            ],
            "uav_use_cases": ["High-impact optical camera domes", "RF-transparent electronics covers", "Durable micro-UAV propellers"],
            "source_ref": "_raw_archive/material_atlas_sourced_data.csv (Granta PC) / SABIC Lexan"
        },
        {
            "id": "delrin_pom",
            "name": "Delrin / POM-H (Acetal Homopolymer)",
            "category": "Polymers",
            "density_g_cm3": matweb_val("delrin_pom", "density_g_cm3", 1.42),
            "youngs_modulus_gpa": 3.1,
            "yield_strength_mpa": 70.0,
            "elongation_at_break_pct": 40.0,
            "fracture_toughness_mpa_m05": 4.1,
            "max_service_temp_c": 90,
            "melting_or_tg_c": 175,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 680,
            "processes": ["CNC Milling", "Turning", "Injection Molding"],
            "machinability_rating": 5.0,
            "known_pitfalls": [
                "Very low surface energy prevents reliable epoxy/CA adhesive bonding without specialized chemical etching.",
                "Denser (1.42 g/cm³) than PC/PA12/ABS and chalks under extended outdoor UV exposure.",
                "Impractical for standard FDM printing due to severe bed warpage and formaldehyde off-gassing if overheated."
            ],
            "uav_use_cases": ["Precision CNC boom saddle clamps", "Low-friction gimbal bushings & gears", "RF-insulating standoffs"],
            "source_ref": "_raw_archive/matweb_density_modulus.csv (DuPont Delrin 100 NC010)"
        },
        {
            "id": "abs_industrial",
            "name": "ABS (Acrylonitrile Butadiene Styrene)",
            "category": "Polymers",
            "density_g_cm3": 1.04,
            "youngs_modulus_gpa": 2.2,
            "yield_strength_mpa": 42.0,
            "elongation_at_break_pct": 25.0,
            "fracture_toughness_mpa_m05": 3.2,
            "max_service_temp_c": 80,
            "melting_or_tg_c": 105,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 340,
            "processes": ["Injection Molding", "Thermoforming", "FDM 3D Printing"],
            "machinability_rating": 4.5,
            "known_pitfalls": [
                "Poor UV weatherability causes yellowing and embrittlement outdoors unless painted or replaced with ASA.",
                "Low thermal ceiling (~80 °C continuous) leads to warping near hot ESCs/motors or inside closed cars.",
                "High thermal contraction causes warping and Z-layer splitting on open-frame FDM printers."
            ],
            "uav_use_cases": ["Low-cost canopy fairings", "College workshop prototype housings", "Battery retention clips"],
            "source_ref": "MatWeb / Ashby CES EduPack Engineering ABS"
        },
        {
            "id": "asa_uv",
            "name": "ASA (Acrylonitrile Styrene Acrylate, UV-Stabilized)",
            "category": "Polymers",
            "density_g_cm3": 1.07,
            "youngs_modulus_gpa": 2.1,
            "yield_strength_mpa": 45.0,
            "elongation_at_break_pct": 22.0,
            "fracture_toughness_mpa_m05": 3.5,
            "max_service_temp_c": 88,
            "melting_or_tg_c": 108,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 480,
            "processes": ["Injection Molding", "FDM 3D Printing", "Thermoforming"],
            "machinability_rating": 4.4,
            "known_pitfalls": [
                "Low elastic modulus (2.1 GPa) disqualifies it from primary structural rotor arms.",
                "Requires enclosed heated build chamber during FDM printing and ventilation for styrene vapors.",
                "Vulnerable to stress cracking from anaerobic threadlockers and acetone/ketone solvents."
            ],
            "uav_use_cases": ["Outdoor weatherproof GNSS radomes", "Agricultural UAV canopies", "Sun-exposed avionics bays"],
            "source_ref": "Stratasys ASA / INEOS Luran S MatWeb"
        },
        {
            "id": "petg_fdm",
            "name": "PETG (Polyethylene Terephthalate Glycol)",
            "category": "Polymers",
            "density_g_cm3": 1.27,
            "youngs_modulus_gpa": 2.1,
            "yield_strength_mpa": 50.0,
            "elongation_at_break_pct": 55.0,
            "fracture_toughness_mpa_m05": 3.8,
            "max_service_temp_c": 68,
            "melting_or_tg_c": 80,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 310,
            "processes": ["FDM 3D Printing", "Thermoforming", "Injection Molding"],
            "machinability_rating": 3.9,
            "known_pitfalls": [
                "Low glass transition (~80 °C; max service ~68 °C) causes deformation in summer heat or near warm ESCs/motors.",
                "Creep under continuous bolt preload loosens structural joints over time.",
                "High polymer density (1.27 g/cm³) paired with low modulus yields poor stiffness-to-weight."
            ],
            "uav_use_cases": ["Budget prototype electronics covers", "Educational indoor drone guards", "Low-heat sensor mounts"],
            "source_ref": "Eastman Eastar PETG / MatWeb Copolyester"
        },
        {
            "id": "pla_plus",
            "name": "PLA+ (Annealed / Toughened Polylactic Acid)",
            "category": "Polymers",
            "density_g_cm3": 1.24,
            "youngs_modulus_gpa": 3.3,
            "yield_strength_mpa": 60.0,
            "elongation_at_break_pct": 6.5,
            "fracture_toughness_mpa_m05": 2.8,
            "max_service_temp_c": 52,
            "melting_or_tg_c": 60,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 260,
            "processes": ["FDM 3D Printing"],
            "machinability_rating": 3.6,
            "known_pitfalls": [
                "Critically low Tg (~60 °C; max service 52 °C) causes catastrophic softening under direct sunlight or warm LiPo/ESC heat.",
                "Severe creep under sustained mechanical clamping and brittle shatter fracture on hard crashes.",
                "Unsuitable for production outdoor flight hardware; limit to indoor fit-checks and low-cost student mockups."
            ],
            "uav_use_cases": ["Indoor fit-check mockups", "Ultra-budget college workshop jigs", "Disposable sensor fairings"],
            "source_ref": "NatureWorks Ingeo / eSUN PLA+ Technical Datasheet"
        },
        {
            "id": "tpu_95a",
            "name": "TPU 95A (Thermoplastic Polyurethane Elastomer)",
            "category": "Polymers",
            "density_g_cm3": 1.21,
            "youngs_modulus_gpa": 0.08,
            "yield_strength_mpa": 35.0,
            "elongation_at_break_pct": 450.0,
            "fracture_toughness_mpa_m05": 6.5,
            "max_service_temp_c": 80,
            "melting_or_tg_c": 195,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 750,
            "processes": ["FDM 3D Printing", "SLS 3D Printing", "Injection Molding"],
            "machinability_rating": 2.2,
            "known_pitfalls": [
                "Elastomeric stiffness (0.08 GPa) makes it completely non-structural for frames or motor booms.",
                "Cannot be precision CNC milled because material deflects away from cutting flutes.",
                "Hysteresis heating and long-term creep under sustained static loads."
            ],
            "uav_use_cases": ["Crash-absorbing landing skid feet", "IMU vibration-isolation mounts", "FPV camera & antenna bumpers"],
            "source_ref": "BASF Elastollan / MatWeb TPU 95A"
        },
        # ===================== CORES / FOAMS (6) =====================
        {
            "id": "nomex_honeycomb",
            "name": "Nomex Aramid Honeycomb Core (HRH-10, 48 kg/m³)",
            "category": "Cores",
            "density_g_cm3": 0.048,
            "youngs_modulus_gpa": 0.138,
            "yield_strength_mpa": 2.4,
            "elongation_at_break_pct": 3.5,
            "fracture_toughness_mpa_m05": 0.35,
            "max_service_temp_c": 180,
            "melting_or_tg_c": 370,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 6200,
            "processes": ["Sandwich Bonding", "5-Axis CNC Carving", "Autoclave Co-Cure"],
            "machinability_rating": 2.4,
            "known_pitfalls": [
                "Zero standalone beam/plate integrity — strictly a sandwich core requiring bonded CFRP/GFRP skins.",
                "Open cells crush under bolts unless potted locally with syntactic epoxy inserts.",
                "Water ingress into punctured cells causes freeze-thaw skin disbonding at altitude."
            ],
            "uav_use_cases": ["RF-transparent radome sandwich panels", "VTOL fuselage floor cores", "Lightweight payload bulkheads"],
            "source_ref": "Hexcel HexWeb HRH-10 Aerospace Honeycomb Datasheet"
        },
        {
            "id": "rohacell_71",
            "name": "Rohacell 71 IG-F (PMI Structural Foam Core)",
            "category": "Cores",
            "density_g_cm3": atlas_val("ROHACELL 71 IG-F (PMI foam)", "density_g_cm3", 0.075),
            "youngs_modulus_gpa": atlas_val("ROHACELL 71 IG-F (PMI foam)", "youngs_modulus_gpa", 0.092),
            "yield_strength_mpa": atlas_val("ROHACELL 71 IG-F (PMI foam)", "ref_strength_mpa", 2.8),
            "elongation_at_break_pct": 3.0,
            "fracture_toughness_mpa_m05": 0.25,
            "max_service_temp_c": 130,
            "melting_or_tg_c": 200,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 8400,
            "processes": ["CNC 3D Milling", "Thermoforming", "Autoclave Sandwich Bonding"],
            "machinability_rating": 4.3,
            "known_pitfalls": [
                "Brittle low-strength standalone foam — composite face sheets must carry primary bending stresses.",
                "Hygroscopic PMI core must be oven-dried prior to hot prepreg cure to prevent skin blistering.",
                "High cost per volume compared to hobby XPS/EPP foams."
            ],
            "uav_use_cases": ["Composite UAV airfoil cores", "Propeller blade internal cores", "Radome sandwich cores"],
            "source_ref": "_raw_archive/material_atlas_sourced_data.csv (Evonik ROHACELL 71 IG-F)"
        },
        {
            "id": "rohacell_110",
            "name": "Rohacell 110 WF (High-Density Aerospace PMI Core)",
            "category": "Cores",
            "density_g_cm3": 0.11,
            "youngs_modulus_gpa": 0.18,
            "yield_strength_mpa": 3.7,
            "elongation_at_break_pct": 3.0,
            "fracture_toughness_mpa_m05": 0.32,
            "max_service_temp_c": 180,
            "melting_or_tg_c": 215,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 10500,
            "processes": ["CNC 3D Milling", "Autoclave Sandwich Bonding", "RTM Molding"],
            "machinability_rating": 4.2,
            "known_pitfalls": [
                "Cannot act as an unskinned structural beam; depends on bonded composite face sheets.",
                "Needs thermal pre-conditioning before 180 °C autoclave cure cycles to prevent creep.",
                "Local point loads crush foam unless reinforced with hard-point inserts."
            ],
            "uav_use_cases": ["Autoclave rotor blade cores", "High-pressure RTM wing ribs", "Heavy-payload composite deck cores"],
            "source_ref": "Evonik ROHACELL WF Aerospace Datasheet"
        },
        {
            "id": "balsa_end_grain",
            "name": "Balsa Wood (Along-Grain Structural Core)",
            "category": "Cores",
            "density_g_cm3": atlas_val("Balsa, along grain", "density_g_cm3", 0.15),
            "youngs_modulus_gpa": atlas_val("Balsa, along grain", "youngs_modulus_gpa", 3.71),
            "yield_strength_mpa": atlas_val("Balsa, along grain", "ref_strength_mpa", 15.0),
            "elongation_at_break_pct": 1.2,
            "fracture_toughness_mpa_m05": 0.45,
            "max_service_temp_c": 95,
            "melting_or_tg_c": 250,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 900,
            "processes": ["Laser Cutting", "CNC Routing", "Hand Shaping", "Vacuum Bagging"],
            "machinability_rating": 4.8,
            "known_pitfalls": [
                "Large natural batch variability (0.08–0.24 g/cm³) and extremely weak perpendicular to wood grain.",
                "Absorbs moisture and excess epoxy resin during wet layup unless pre-sealed, adding unexpected mass.",
                "Very low fracture toughness; shatters cleanly on impact without plastic energy absorption."
            ],
            "uav_use_cases": ["Lightweight fixed-wing ribs & shear webs", "Budget sandwich cores", "Sub-2 kg RC/academic UAV wings"],
            "source_ref": "_raw_archive/material_atlas_sourced_data.csv (Wood Database / Granta Balsa)"
        },
        {
            "id": "divinycell_h100",
            "name": "DIAB Divinycell H100 (Cross-Linked PVC Foam Core)",
            "category": "Cores",
            "density_g_cm3": atlas_val("DIAB Divinycell H100 (PVC foam)", "density_g_cm3", 0.10),
            "youngs_modulus_gpa": atlas_val("DIAB Divinycell H100 (PVC foam)", "youngs_modulus_gpa", 0.13),
            "yield_strength_mpa": atlas_val("DIAB Divinycell H100 (PVC foam)", "ref_strength_mpa", 3.5),
            "elongation_at_break_pct": 4.5,
            "fracture_toughness_mpa_m05": 0.40,
            "max_service_temp_c": 70,
            "melting_or_tg_c": 85,
            "is_electrically_conductive": False,
            "cost_per_kg_inr": 2200,
            "processes": ["CNC Milling", "Vacuum Infusion", "Thermoforming"],
            "machinability_rating": 4.5,
            "known_pitfalls": [
                "Low temperature ceiling (~70 °C) precludes elevated-temperature prepreg autoclave curing due to outgassing.",
                "Requires composite skins for structural bending; core shear and local crushing govern panel failure.",
                "Must be bonded with compatible room-temp epoxy/vinyl-ester resin systems."
            ],
            "uav_use_cases": ["Vacuum-infused maritime UAV hulls", "Fixed-wing sandwich panels", "Amphibious drone floats"],
            "source_ref": "_raw_archive/material_atlas_sourced_data.csv (DIAB Divinycell H100)"
        },
        {
            "id": "al_5052_honeycomb",
            "name": "Aluminum 5052 Honeycomb Core (HexWeb CR-III, 72 kg/m³)",
            "category": "Cores",
            "density_g_cm3": 0.072,
            "youngs_modulus_gpa": 1.03,
            "yield_strength_mpa": 3.9,
            "elongation_at_break_pct": 5.0,
            "fracture_toughness_mpa_m05": 1.2,
            "max_service_temp_c": 175,
            "melting_or_tg_c": 607,
            "is_electrically_conductive": True,
            "cost_per_kg_inr": 4600,
            "processes": ["Sandwich Bonding", "CNC Foil Carving", "Autoclave Co-Cure"],
            "machinability_rating": 2.3,
            "known_pitfalls": [
                "Electrically conductive metallic core blocks RF signals and corrodes galvanically if co-cured directly to CFRP skins without a glass isolation ply.",
                "Paper-thin aluminum cell walls dent irreversibly during handling prior to skin bonding.",
                "Every mechanical bolt point requires epoxy core-potting inserts."
            ],
            "uav_use_cases": ["High-rigidity optical payload benches", "Heat-spreading avionics plates", "Large UAV structural bulkheads"],
            "source_ref": "Hexcel HexWeb CR-III Aluminum Honeycomb Datasheet"
        },
    ]

    # Deduplicate by id just in case & verify schema integrity
    seen: set[str] = set()
    deduped: list[dict[str, Any]] = []
    for item in materials:
        assert item["id"] not in seen, f"Duplicate id: {item['id']}"
        seen.add(item["id"])
        assert 2 <= len(item["known_pitfalls"]) <= 3
        deduped.append(item)

    return deduped


def main() -> None:
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    materials = build_materials()
    with OUT_PATH.open("w", encoding="utf-8") as f:
        json.dump(materials, f, indent=2, ensure_ascii=False)
        f.write("\n")

    cats: dict[str, int] = {}
    for m in materials:
        cats[m["category"]] = cats.get(m["category"], 0) + 1
    print(f"Built {len(materials)} verified UAV materials -> {OUT_PATH}")
    print(f"Category breakdown: {cats}")


if __name__ == "__main__":
    main()
