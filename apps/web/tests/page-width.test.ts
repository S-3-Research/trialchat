import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Pages under the shared Header must pick their width via <PageShell width="wide" | "narrow">
// (see components/page/Page.tsx) instead of a page-level `mx-auto max-w-*` wrapper, so every
// page uses the same frame and the same two measures.
const MAIN = join(__dirname, "..", "app", "(trial-chat)", "(main)");

function pageFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pageFiles(path);
    return name === "page.tsx" ? [path] : [];
  });
}

describe("page width convention", () => {
  it("no (main) page adds its own centered max-width wrapper", () => {
    const offenders = pageFiles(MAIN).flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .map((line, i) => ({ line, i }))
        .filter(({ line }) => /\bmx-auto\b/.test(line) && /\bmax-w-/.test(line))
        .map(({ i }) => `${relative(MAIN, file)}:${i + 1}`),
    );
    expect(offenders).toEqual([]);
  });
});
