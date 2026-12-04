import { findGlossaryTerms } from "@/lib/glossary";

/**
 * Rehype plugin for chat answers: wraps each dictionary term's first
 * occurrence in the message in `<span data-glossary="<term>">`, which the
 * markdown `span` component renders as a <GlossaryTerm>. Leaves links, code
 * and headings alone. Minimal local hast types — only text/element nodes
 * are touched.
 */

type Text = { type: "text"; value: string };
type Element = { type: "element"; tagName: string; properties?: Record<string, unknown>; children: Node[] };
type Node = Text | Element | { type: string; children?: Node[] };

const SKIP = new Set(["a", "code", "pre", "h1", "h2", "h3", "h4", "h5", "h6", "th", "kbd"]);

export const GLOSSARY_ATTR = "data-glossary";

function annotate(node: Node, seen: Set<string>) {
  if (!("children" in node) || !node.children) return;
  if (node.type === "element" && SKIP.has((node as Element).tagName)) return;
  const out: Node[] = [];
  for (const child of node.children) {
    if (child.type !== "text") {
      annotate(child, seen);
      out.push(child);
      continue;
    }
    const { value } = child as Text;
    let last = 0;
    for (const { start, end, entry } of findGlossaryTerms(value)) {
      if (seen.has(entry.term)) continue;
      seen.add(entry.term);
      if (start > last) out.push({ type: "text", value: value.slice(last, start) });
      out.push({
        type: "element",
        tagName: "span",
        properties: { dataGlossary: entry.term },
        children: [{ type: "text", value: value.slice(start, end) }],
      });
      last = end;
    }
    if (!last) out.push(child);
    else if (last < value.length) out.push({ type: "text", value: value.slice(last) });
  }
  node.children = out;
}

export function rehypeGlossary() {
  return (tree: Node) => annotate(tree, new Set());
}
