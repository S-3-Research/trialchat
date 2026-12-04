import { describe, expect, it } from "vitest";
import { rehypeGlossary } from "@/lib/rehypeGlossary";

type N = { type: string; value?: string; tagName?: string; properties?: Record<string, unknown>; children?: N[] };
const text = (value: string): N => ({ type: "text", value });
const el = (tagName: string, ...children: N[]): N => ({ type: "element", tagName, properties: {}, children });
const tagged = (n: N): string[] =>
  n.type === "element" && n.properties?.dataGlossary ? [`${n.properties.dataGlossary}:${n.children?.[0]?.value}`] : (n.children ?? []).flatMap(tagged);
const flat = (n: N): string => (n.type === "text" ? n.value ?? "" : (n.children ?? []).map(flat).join(""));

describe("rehypeGlossary", () => {
  it("tags each term's first occurrence and keeps the text intact", () => {
    const tree: N = { type: "root", children: [el("p", text("You need an MRI and a PET scan. A second MRI follows."))] };
    const before = flat(tree);
    rehypeGlossary()(tree as never);
    expect(tagged(tree)).toEqual(["MRI:MRI", "PET scan:PET"]);
    expect(flat(tree)).toBe(before);
  });

  it("skips links, code and headings but not bold text", () => {
    const tree: N = {
      type: "root",
      children: [el("h2", text("MRI")), el("p", el("a", text("MoCA")), text(" "), el("code", text("ECG")), text(" "), el("strong", text("placebo")))],
    };
    rehypeGlossary()(tree as never);
    expect(tagged(tree)).toEqual(["Placebo:placebo"]);
  });
});
