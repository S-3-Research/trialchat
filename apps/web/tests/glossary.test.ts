import { describe, expect, it } from "vitest";
import { findFirstGlossaryTerms, findGlossaryTerms, interventionEntry, phaseEntry } from "@/lib/glossary";

const found = (text: string) => findGlossaryTerms(text).map((m) => [text.slice(m.start, m.end), m.entry.term]);

describe("glossary", () => {
  it("normalizes phase and intervention enum spellings", () => {
    expect(phaseEntry("PHASE2")?.term).toBe("Phase 2");
    expect(phaseEntry("phase_1_phase_2")?.term).toBe("Phase 1/2");
    expect(phaseEntry("na")?.term).toMatch(/Not applicable/);
    expect(interventionEntry("Biological / Vaccine")?.term).toBe("Biological / Vaccine");
    expect(interventionEntry("unknown")).toBeUndefined();
  });

  it("matches abbreviations case-sensitively and phrases case-insensitively", () => {
    expect(found("Amyloid PET or a pet at home")).toEqual([["Amyloid PET", "PET scan"]]);
    expect(found("eGFR ≥ 30; EGFR mutation")).toEqual([["eGFR", "eGFR"]]);
    expect(found("Mild Cognitive Impairment (MCI) due to AD")).toEqual([
      ["Mild Cognitive Impairment", "Mild cognitive impairment (MCI)"],
      ["MCI", "Mild cognitive impairment (MCI)"],
      ["AD", "Alzheimer's disease (AD)"],
    ]);
  });

  it("prefers the longest term and handles plurals and word boundaries", () => {
    expect(found("CDR-SB of 2; CDR global 0.5")).toEqual([
      ["CDR-SB", "CDR-SB"],
      ["CDR global", "CDR"],
    ]);
    expect(found("No benzodiazepines or blood thinners")).toEqual([
      ["benzodiazepines", "Benzodiazepine"],
      ["blood thinners", "Anticoagulant"],
    ]);
    expect(found("ADAS-Cog13, taurine, roadmap")).toEqual([["ADAS-Cog13", "ADAS-Cog"]]);
    expect(found("biomarker-confirmed")).toEqual([["biomarker", "Biomarker"]]);
  });

  it("keeps only each term's first occurrence across a block", () => {
    const block = findFirstGlossaryTerms(["MRI at screening", "No MRI contraindication", "Repeat MRI"]);
    expect(block.map((ms) => ms.map((m) => m.entry.term))).toEqual([["MRI", "Screening"], ["Contraindication"], []]);
  });
});
