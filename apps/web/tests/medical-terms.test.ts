import { describe, expect, it } from "vitest";
import { correctMedicalTerms } from "@/lib/medicalTermsCorrection";

describe("correctMedicalTerms", () => {
  it("adds the possessive only when it's missing", () => {
    expect(correctMedicalTerms("Find Alzheimer's clinical trials")).toBe("Find Alzheimer's clinical trials");
    expect(correctMedicalTerms("Find Alzheimer’s clinical trials")).toBe("Find Alzheimer’s clinical trials");
    expect(correctMedicalTerms("trials for alzheimers near me")).toBe("trials for Alzheimer's near me");
    expect(correctMedicalTerms("Alzheimer disease studies")).toBe("Alzheimer's disease studies");
  });
});
