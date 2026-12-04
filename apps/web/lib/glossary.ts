/**
 * Plain-language explanations for the fixed trial vocabulary (phases,
 * intervention types), shown by <GlossaryTerm>. Keyed by the API's raw enum
 * values, not display labels. General education only — not advice about a
 * specific trial.
 */

export type GlossaryEntry = { term: string; definition: string };

const PHASES: Record<string, GlossaryEntry> = {
  na: {
    term: "Phase: Not applicable",
    definition:
      "Phases describe how a new medicine is tested. Studies of devices, behavior changes, or other approaches that don't follow those steps are labeled N/A.",
  },
  early_phase1: {
    term: "Early Phase 1",
    definition:
      "Sometimes called Phase 0. A very small first study that uses tiny doses to see how a medicine acts in the body. It isn't meant to treat the condition.",
  },
  phase1: {
    term: "Phase 1",
    definition:
      "The first time a treatment is tested in people, usually a small group. The main goals are checking safety and finding the right dose.",
  },
  phase2: {
    term: "Phase 2",
    definition:
      "Tests whether the treatment helps with the condition while continuing to check safety, usually in up to a few hundred people.",
  },
  phase3: {
    term: "Phase 3",
    definition:
      "Compares the treatment with a standard treatment or a placebo in a large group to confirm it works and watch for side effects. Results can support approval.",
  },
  phase4: {
    term: "Phase 4",
    definition:
      "Takes place after a treatment is approved, to learn more about long-term safety and how well it works in everyday use.",
  },
  "phase1/phase2": {
    term: "Phase 1/2",
    definition:
      "Combines Phase 1 and Phase 2 in one study: it checks safety and dosing first, then starts testing whether the treatment helps.",
  },
  "phase2/phase3": {
    term: "Phase 2/3",
    definition:
      "Combines Phase 2 and Phase 3 in one study: it tests whether the treatment helps, then confirms the results in a larger group.",
  },
};

const INTERVENTION_TYPES: Record<string, GlossaryEntry> = {
  drug: {
    term: "Drug",
    definition: "A medicine — taken as a pill, injection, patch, or another way — being studied for safety or how well it works.",
  },
  device: {
    term: "Device",
    definition: "A medical tool, such as an implant, monitor, wearable, or app, used to diagnose, track, or treat a condition.",
  },
  "biological/vaccine": {
    term: "Biological / Vaccine",
    definition: "A treatment made from living sources, such as a vaccine, antibody, blood product, or cell therapy.",
  },
  "procedure/surgery": {
    term: "Procedure / Surgery",
    definition: "A surgery or other hands-on medical procedure performed by a clinician.",
  },
  radiation: {
    term: "Radiation",
    definition: "Treatment that uses targeted radiation, such as X-rays or protons, often to treat cancer.",
  },
  behavioral: {
    term: "Behavioral",
    definition:
      "A program that changes habits or ways of thinking, such as exercise, diet coaching, brain training, or therapy. Usually doesn't involve medicine.",
  },
  genetic: {
    term: "Genetic",
    definition: "An approach that works with genes, such as gene therapy or genetic testing.",
  },
  dietary_supplement: {
    term: "Dietary Supplement",
    definition: "A vitamin, mineral, herb, or other supplement, usually taken by mouth.",
  },
  combination_product: {
    term: "Combination Product",
    definition: "Two or more types combined into one product, such as a medicine delivered by a device like a prefilled injector.",
  },
  diagnostic_test: {
    term: "Diagnostic Test",
    definition:
      "A test studied for how well it detects or tracks a condition, such as a blood test, brain scan, or memory assessment.",
  },
  other: {
    term: "Other",
    definition: "An approach that doesn't fit the other categories.",
  },
};

/** "PHASE1", "Phase 1/Phase 2", "phase1, phase2" → "phase1" / "phase1/phase2". */
function normalizePhase(phase: string): string {
  const key = phase.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (key === "n/a" || key === "not_applicable") return "na";
  if (key.startsWith("early")) return "early_phase1";
  const nums = key.match(/\d/g);
  return nums ? nums.map((n) => `phase${n}`).join("/") : key;
}

export function phaseEntry(phase: string | undefined): GlossaryEntry | undefined {
  return phase ? PHASES[normalizePhase(phase)] : undefined;
}

export function interventionEntry(type: string | undefined): GlossaryEntry | undefined {
  return type ? INTERVENTION_TYPES[type.trim().toLowerCase().replace(/\s*\/\s*/g, "/").replace(/\s+/g, "_")] : undefined;
}

/**
 * Free-text dictionary: terms auto-explained wherever <GlossaryText> renders
 * trial text (eligibility criteria). Weighted toward memory/dementia trials.
 * `match` lists the spellings to find; abbreviations with two or more
 * consecutive capitals match case-sensitively (so "PET" never matches "pet",
 * "eGFR" never matches the gene EGFR), everything else case-insensitively,
 * with an optional plural "s"/"es". Prefer leaving out an ambiguous
 * abbreviation to explaining it wrongly.
 */
const TERMS: (GlossaryEntry & { match: string[] })[] = [
  // Study design and participation
  { term: "Placebo", match: ["placebo"], definition: "A look-alike treatment with no active ingredient. Comparing against it shows whether effects come from the real treatment." },
  { term: "Randomized", match: ["randomized", "randomised", "randomization", "randomisation", "randomly assigned"], definition: "Participants are put into groups by chance, like a coin flip, so the groups can be compared fairly." },
  { term: "Double-blind", match: ["double-blind", "double blind", "double-blinded"], definition: "Neither participants nor the study team know who gets which treatment until the study ends, which keeps the results unbiased." },
  { term: "Open-label", match: ["open-label", "open label"], definition: "Everyone knows which treatment is being given — there's no placebo or blinding." },
  { term: "Informed consent", match: ["informed consent"], definition: "Learning about a study's purpose, risks, and benefits before agreeing in writing to take part. You can leave a study at any time." },
  { term: "Legally authorized representative", match: ["legally authorized representative", "legally acceptable representative", "LAR"], definition: "Someone legally allowed to give consent for a participant, such as a guardian or healthcare proxy." },
  { term: "Study partner", match: ["study partner", "study partners", "informant"], definition: "A family member or friend who knows you well, can come to some visits, and can describe your memory and daily life to the study team." },
  { term: "Screening", match: ["screening"], definition: "Visits and tests before the study starts to check whether you qualify." },
  { term: "Baseline", match: ["baseline"], definition: "The starting point — measurements taken before treatment begins, used for comparison later in the study." },
  { term: "Washout period", match: ["washout period", "washout", "wash-out"], definition: "A set time without certain medicines before the study starts, so they don't affect the results. Only stop a medicine with your doctor's guidance." },
  { term: "Stable dose", match: ["stable dose", "stable dosage", "stable dosing"], definition: "Taking the same amount of a medicine, without changes, for a set time before and during the study." },
  { term: "Standard of care", match: ["standard of care"], definition: "The usual treatment doctors give for a condition outside of a study." },
  { term: "Investigator", match: ["principal investigator", "investigator"], definition: "The doctor or researcher who leads the study at a site and decides whether you qualify." },
  { term: "Healthy volunteer", match: ["healthy volunteer"], definition: "Someone without the condition being studied who takes part, often to provide a comparison." },
  { term: "Adverse event", match: ["adverse event", "serious adverse event"], definition: "Any unwanted health problem during a study, whether or not the treatment caused it." },
  { term: "Contraception", match: ["contraception", "contraceptive", "birth control"], definition: "Ways to prevent pregnancy. Often required because a treatment's effects on an unborn baby aren't known." },
  { term: "Childbearing potential", match: ["childbearing potential", "child-bearing potential", "WOCBP"], definition: "Able to become pregnant — generally anyone who menstruates and hasn't gone through menopause or had sterilization surgery." },
  { term: "Contraindication", match: ["contraindication", "contraindicated"], definition: "A reason a test or treatment shouldn't be used for someone because it could be harmful — for example, metal implants for an MRI." },
  { term: "Comorbidity", match: ["comorbidity", "comorbidities", "comorbid"], definition: "Another health condition someone has at the same time." },

  // Memory, thinking and dementia
  { term: "Alzheimer's disease (AD)", match: ["AD"], definition: "Short for Alzheimer's disease, a brain disease that gradually affects memory, thinking, and daily life." },
  { term: "Mild cognitive impairment (MCI)", match: ["mild cognitive impairment", "MCI"], definition: "Memory or thinking problems that are noticeable but don't yet get in the way of daily life much. Sometimes, but not always, an early stage of Alzheimer's." },
  { term: "Dementia", match: ["dementia"], definition: "A decline in memory and thinking severe enough to interfere with daily life. Alzheimer's is the most common cause." },
  { term: "Prodromal", match: ["prodromal"], definition: "An early stage before full symptoms. \"Prodromal Alzheimer's\" usually means mild symptoms plus Alzheimer's biomarkers." },
  { term: "Cognitively normal", match: ["cognitively normal", "cognitively unimpaired", "cognitively intact"], definition: "Memory and thinking within the normal range for your age on standard tests." },
  { term: "Neurodegenerative disease", match: ["neurodegenerative disease", "neurodegenerative disorder", "neurodegenerative"], definition: "A disease in which brain or nerve cells gradually stop working, such as Alzheimer's or Parkinson's." },
  { term: "Dementia with Lewy bodies (DLB)", match: ["dementia with Lewy bodies", "Lewy body dementia", "DLB"], definition: "A type of dementia caused by protein deposits that affects thinking, movement, and sleep, and can cause hallucinations." },
  { term: "Psychosis", match: ["psychosis", "psychotic"], definition: "Losing touch with reality — for example, having hallucinations or delusions." },
  { term: "Hallucination", match: ["hallucination"], definition: "Seeing, hearing, or feeling things that aren't there." },
  { term: "Delusion", match: ["delusion"], definition: "A firmly held false belief, such as believing someone is stealing from you." },
  { term: "Agitation", match: ["agitation"], definition: "Restlessness, irritability, or aggressive behavior. Common in dementia." },

  // Memory and behavior tests
  { term: "MMSE", match: ["Mini-Mental State Examination", "Mini Mental State Examination", "MMSE"], definition: "A short 30-point test of memory and thinking. Higher is better; studies often require a score in a certain range." },
  { term: "MoCA", match: ["Montreal Cognitive Assessment", "MoCA"], definition: "A 30-point test of memory, attention, and other thinking skills. Higher is better; 26 or more is usually considered normal." },
  { term: "CDR", match: ["Clinical Dementia Rating", "CDR Global", "CDR"], definition: "A dementia rating based on interviews with you and a study partner. 0 is normal, 0.5 very mild, and higher numbers more severe." },
  { term: "CDR-SB", match: ["CDR-SB", "CDR Sum of Boxes"], definition: "Adds up six areas of the Clinical Dementia Rating into a 0–18 score. Higher means more impairment." },
  { term: "ADAS-Cog", match: ["ADAS-Cog11", "ADAS-Cog13", "ADAS-Cog14", "ADAS-Cog"], definition: "A detailed test of memory, language, and thinking used in many Alzheimer's studies. Higher scores mean more impairment." },
  { term: "NPI", match: ["Neuropsychiatric Inventory", "NPI"], definition: "A caregiver questionnaire about behavior and mood symptoms such as agitation, hallucinations, or depression." },
  { term: "C-SSRS", match: ["Columbia Suicide Severity Rating Scale", "C-SSRS"], definition: "A standard set of questions about suicidal thoughts and behavior, asked for safety in many studies." },
  { term: "Suicidal ideation", match: ["suicidal ideation"], definition: "Thoughts about ending one's life. Studies check for this for safety. If you're struggling, call or text 988 (U.S.)." },
  { term: "DSM-5", match: ["DSM-5", "DSM-IV", "DSM"], definition: "The standard manual clinicians use to diagnose mental health conditions." },
  { term: "NIA-AA criteria", match: ["NIA-AA"], definition: "Research guidelines from the National Institute on Aging and the Alzheimer's Association for diagnosing Alzheimer's, often using biomarkers." },

  // Biomarkers and imaging
  { term: "Biomarker", match: ["biomarker"], definition: "A measurable sign of a disease process, from a blood test, brain scan, or spinal fluid test." },
  { term: "Amyloid", match: ["beta-amyloid", "amyloid-beta", "amyloid beta", "amyloid"], definition: "A protein that can clump into plaques in the brain. Amyloid plaques are a hallmark of Alzheimer's disease." },
  { term: "Anti-amyloid treatment", match: ["anti-amyloid"], definition: "Treatments such as lecanemab (Leqembi) and donanemab (Kisunla) that clear amyloid plaques from the brain." },
  { term: "Tau", match: ["tau"], definition: "A protein that forms tangles inside brain cells in Alzheimer's and some other diseases." },
  { term: "PET scan", match: ["positron emission tomography", "amyloid PET", "tau PET", "PET"], definition: "A brain scan that uses a small amount of a radioactive tracer to show things like amyloid or tau buildup." },
  { term: "MRI", match: ["magnetic resonance imaging", "MRI"], definition: "A scan that uses magnets and radio waves (no radiation) to take detailed pictures of the brain or body." },
  { term: "ARIA", match: ["amyloid-related imaging abnormalities", "ARIA"], definition: "Brain swelling or small bleeds seen on MRI, a known side effect of some anti-amyloid treatments. Often without symptoms, but closely monitored." },
  { term: "Cerebrospinal fluid (CSF)", match: ["cerebrospinal fluid", "CSF"], definition: "The fluid around the brain and spinal cord. A sample can be tested for Alzheimer's biomarkers." },
  { term: "Lumbar puncture", match: ["lumbar puncture", "spinal tap"], definition: "A procedure that uses a thin needle in the lower back to collect a small sample of spinal fluid." },
  { term: "APOE", match: ["APOE4", "APOE ε4", "APOE e4", "APOE"], definition: "A gene with several versions. The ε4 version raises the risk of Alzheimer's, and of ARIA with some treatments." },

  // Medicines
  { term: "Cholinesterase inhibitor", match: ["acetylcholinesterase inhibitor", "cholinesterase inhibitor", "AChEI"], definition: "A group of Alzheimer's medicines — donepezil (Aricept), rivastigmine (Exelon), galantamine — that can help with memory symptoms." },
  { term: "Memantine", match: ["memantine"], definition: "An Alzheimer's medicine (Namenda) used for moderate to severe stages." },
  { term: "Anticoagulant", match: ["anticoagulant", "anticoagulation", "blood thinner"], definition: "A blood thinner such as warfarin or apixaban. Often excluded because of bleeding risk with some procedures or treatments." },
  { term: "Benzodiazepine", match: ["benzodiazepine"], definition: "A group of calming or sleep medicines, such as lorazepam (Ativan) or alprazolam (Xanax)." },
  { term: "Antipsychotic", match: ["antipsychotic"], definition: "Medicines that treat psychosis, such as hallucinations or delusions." },

  // Health checks and labs
  { term: "ECG", match: ["electrocardiogram", "ECG", "EKG"], definition: "A quick, painless test that records the heart's electrical activity." },
  { term: "QTc interval", match: ["QT prolongation", "QT interval", "QTcF", "QTc"], definition: "An ECG measurement of how long the heart takes to recharge between beats. Some medicines lengthen it, which can raise the risk of rhythm problems." },
  { term: "BMI", match: ["body mass index", "BMI"], definition: "A measure of body size from height and weight. 18.5–24.9 is considered a healthy range for most adults." },
  { term: "eGFR", match: ["estimated glomerular filtration rate", "creatinine clearance", "eGFR"], definition: "A blood-test estimate of how well the kidneys filter waste. Lower numbers mean weaker kidney function." },
  { term: "HbA1c", match: ["hemoglobin A1c", "HbA1c", "A1c"], definition: "A blood test showing average blood sugar over the past 2–3 months, used to diagnose and track diabetes." },
  { term: "Liver tests (ALT/AST)", match: ["liver function tests", "liver enzymes", "ALT", "AST"], definition: "Blood tests that check for liver irritation or damage." },
  { term: "ULN", match: ["upper limit of normal", "ULN"], definition: "The top of a lab test's normal range. \"2× ULN\" means twice that value." },
  { term: "Hypertension", match: ["hypertension"], definition: "High blood pressure." },
  { term: "TIA", match: ["transient ischemic attack", "TIA"], definition: "A \"mini-stroke\" — brief stroke-like symptoms that go away within a day." },
  { term: "Malignancy", match: ["malignancy", "malignancies"], definition: "Cancer." },
  { term: "Substance use disorder", match: ["substance use disorder", "alcohol use disorder", "substance abuse"], definition: "Ongoing use of alcohol or drugs that causes health or life problems." },
  { term: "CNS", match: ["central nervous system", "CNS"], definition: "The central nervous system — the brain and spinal cord." },
  { term: "ECOG performance status", match: ["ECOG performance status", "ECOG"], definition: "A 0–5 scale of how well someone handles daily activities. 0 is fully active; higher numbers mean more limited." },
];

export type GlossaryMatch = { start: number; end: number; entry: GlossaryEntry };

let byTerm: Map<string, GlossaryEntry> | undefined;

/** A free-text dictionary entry by its `term` (how rehypeGlossary tags matches in rendered markdown). */
export function glossaryEntryByTerm(term: string): GlossaryEntry | undefined {
  byTerm ??= new Map(TERMS.map(({ term, definition }) => [term, { term, definition }]));
  return byTerm.get(term);
}

const normalizeQuotes = (s: string) => s.replace(/’/g, "'");
const isCaseSensitive = (pattern: string) => /[A-Z]{2}/.test(pattern) && !/\s/.test(pattern);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

let matcher: { re: RegExp; exact: Map<string, GlossaryEntry>; folded: Map<string, GlossaryEntry> } | undefined;

function getMatcher() {
  if (matcher) return matcher;
  const exact = new Map<string, GlossaryEntry>();
  const folded = new Map<string, GlossaryEntry>();
  const patterns: string[] = [];
  for (const { match, ...entry } of TERMS) {
    for (const p of match) {
      if (isCaseSensitive(p)) exact.set(p, entry);
      else folded.set(p.toLowerCase(), entry);
      patterns.push(p);
    }
  }
  // Longest first, so "CDR-SB" wins over "CDR" and "amyloid PET" over "amyloid".
  patterns.sort((a, b) => b.length - a.length);
  const body = patterns.map((p) => escapeRe(p).replace(/'/g, "['’]").replace(/ /g, "\\s+")).join("|");
  matcher = { re: new RegExp(`(?<!\\w)(?:${body})(?:e?s)?(?!\\w)`, "gi"), exact, folded };
  return matcher;
}

function lookup(text: string): GlossaryEntry | undefined {
  const { exact, folded } = getMatcher();
  const t = normalizeQuotes(text).replace(/\s+/g, " ");
  const singulars = [t, t.replace(/es$/i, ""), t.replace(/s$/i, "")];
  for (const s of singulars) {
    // Case-sensitive patterns live only in `exact`, so "pet" never finds "PET".
    const hit = exact.get(s) ?? folded.get(s.toLowerCase());
    if (hit) return hit;
  }
  return undefined;
}

/** Dictionary terms in `text`, in order and non-overlapping. */
export function findGlossaryTerms(text: string): GlossaryMatch[] {
  const { re } = getMatcher();
  const out: GlossaryMatch[] = [];
  re.lastIndex = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const entry = lookup(m[0]);
    if (entry) out.push({ start: m.index, end: m.index + m[0].length, entry });
  }
  return out;
}

/** `findGlossaryTerms` for a block of texts, keeping only each term's first occurrence across the block. */
export function findFirstGlossaryTerms(texts: string[]): GlossaryMatch[][] {
  const seen = new Set<string>();
  return texts.map((text) =>
    findGlossaryTerms(text).filter(({ entry }) => !seen.has(entry.term) && !!seen.add(entry.term)),
  );
}
