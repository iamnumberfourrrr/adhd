/**
 * `adhd search` and the `adhd_search` MCP tool: find which Doc, and which section of it, already covers a question.
 * Each Doc renders as `serve` would (without running diagram preparation) and splits at its headings; a section
 * matches when every query word appears in the Doc title, its heading or its text.
 */
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { listCollectionDocs } from "./collections.ts";
import type { Registry } from "./component.ts";
import type { Collection } from "./config.ts";
import { plainText, renderDoc } from "./doc/render.ts";

export interface SearchHit {
  collection: string;
  /** Absolute path of the Doc. */
  path: string;
  title: string;
  /** Heading id of the section; undefined for the text before the first heading. */
  anchor?: string;
  heading?: string;
  snippet: string;
  score: number;
}

interface Section {
  anchor?: string;
  heading?: string;
  text: string;
}

const HEADING = /<h([2-6])\b[^>]*\bid="([^"]*)"[^>]*>([\s\S]*?)<\/h\1>/g;
/** Sections of one Doc shown at most, so one long Doc cannot fill the results. */
const PER_DOC = 3;

function sections(html: string): Section[] {
  const out: Section[] = [];
  let last = 0;
  let current: Section = { text: "" };
  for (const m of html.matchAll(HEADING)) {
    current.text = plainText(html.slice(last, m.index));
    out.push(current);
    current = { anchor: m[2]!, heading: plainText(m[3]!), text: "" };
    last = m.index + m[0].length;
  }
  current.text = plainText(html.slice(last));
  out.push(current);
  return out;
}

function count(haystack: string, term: string): number {
  let n = 0;
  for (let i = haystack.indexOf(term); i >= 0; i = haystack.indexOf(term, i + term.length)) n++;
  return n;
}

/** About 160 characters of `text` around the first query word it contains, cut at word boundaries. */
function snippet(text: string, terms: string[]): string {
  const lower = text.toLowerCase();
  const at = Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0));
  if (!Number.isFinite(at)) return text.length > 160 ? `${text.slice(0, 160).replace(/\s+\S*$/, "")}…` : text;
  let start = Math.max(0, at - 60);
  let end = Math.min(text.length, at + 100);
  if (start > 0) start = text.indexOf(" ", start) + 1 || start;
  if (end < text.length) end = text.lastIndexOf(" ", end) > at ? text.lastIndexOf(" ", end) : end;
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}

/** Best-matching sections across the Collections, highest score first; title words weigh most, then headings, then text. */
export function searchDocs(collections: Collection[], registry: Registry, query: string, limit = 10): SearchHit[] {
  const terms = [...new Set(query.toLowerCase().split(/\s+/).filter((t) => t !== ""))];
  if (terms.length === 0) return [];
  const hits: SearchHit[] = [];
  for (const collection of collections) {
    for (const entry of listCollectionDocs(collection)) {
      const doc = renderDoc(readFileSync(entry.path, "utf8"), { registry, docPath: entry.path });
      const title = doc.title ?? entry.rel.replace(/\.md$/i, "");
      const titleLower = title.toLowerCase();
      const docHits: SearchHit[] = [];
      for (const s of sections(doc.html)) {
        const heading = (s.heading ?? "").toLowerCase();
        const text = s.text.toLowerCase();
        let score = 0;
        for (const t of terms) {
          const inTitle = titleLower.includes(t);
          const inHeading = heading.includes(t);
          const inText = Math.min(count(text, t), 5);
          if (!inTitle && !inHeading && inText === 0) {
            score = 0;
            break;
          }
          score += (inTitle ? 10 : 0) + (inHeading ? 5 : 0) + inText;
        }
        if (score === 0) continue;
        docHits.push({ collection: collection.name, path: entry.path, title, anchor: s.anchor, heading: s.heading, snippet: snippet(s.text, terms), score });
      }
      hits.push(...docHits.sort((a, b) => b.score - a.score).slice(0, PER_DOC));
    }
  }
  return hits.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path)).slice(0, limit);
}

/** Hits as text: `path#anchor`, then `Title > Heading` and the snippet, indented. Paths are relative to `cwd` when inside it. */
export function formatHits(hits: SearchHit[], cwd: string): string {
  return hits
    .map((h) => {
      const rel = relative(cwd, h.path);
      const shown = rel === "" || rel.startsWith("..") ? h.path : rel;
      const lines = [`${shown}${h.anchor ? `#${h.anchor}` : ""}  (${h.collection})`, `  ${h.heading ? `${h.title} > ${h.heading}` : h.title}`];
      if (h.snippet) lines.push(`  ${h.snippet}`);
      return lines.join("\n");
    })
    .join("\n\n");
}
