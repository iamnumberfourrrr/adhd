/**
 * A Collection's site navigation, shared by `adhd build` and `adhd serve`: the sidebar sections, the reading order
 * behind previous/next, the search index and the "Edit this page" link. Callers supply the URLs.
 */
import { relative, sep } from "node:path";
import type { SiteChrome } from "./chrome/page.ts";
import { type Heading, plainText } from "./doc/render.ts";

/** One Doc as the sidebar sees it; `rel` is its path in the Collection, `/`-separated. */
export interface NavDoc {
  rel: string;
  title: string;
  order?: number;
}

/** One sidebar section: the top-level Docs (`folder` `""`, no title) or one top-level folder. */
export interface NavSection {
  folder: string;
  title?: string;
  /** The folder's `index.md`: it names the section and is its landing page. */
  index?: NavDoc;
  docs: NavDoc[];
}

export interface SiteNav {
  sections: NavSection[];
  /** Every Doc in reading order (previous/next follow it). */
  order: NavDoc[];
}

const INFINITY = Number.POSITIVE_INFINITY;
const byOrder = (a: NavDoc, b: NavDoc) => (a.order ?? INFINITY) - (b.order ?? INFINITY) || a.title.localeCompare(b.title);

/**
 * Top-level Docs first, then one section per top-level folder; within each, by `order`, then title. A folder's
 * `index.md` titles its section, leads it and orders it among the folders by its `order` (then folder name).
 */
export function siteNav(docs: NavDoc[]): SiteNav {
  const groups = new Map<string, NavDoc[]>();
  for (const d of docs) {
    const folder = d.rel.includes("/") ? d.rel.slice(0, d.rel.indexOf("/")) : "";
    groups.set(folder, [...(groups.get(folder) ?? []), d]);
  }
  const sections = [...groups].map(([folder, group]): NavSection => {
    const index = folder ? group.find((d) => /^[^/]+\/index\.md$/i.test(d.rel)) : undefined;
    return {
      folder,
      title: folder ? (index?.title ?? folder) : undefined,
      index,
      docs: group.filter((d) => d !== index).sort(byOrder),
    };
  });
  sections.sort(
    (a, b) =>
      (a.folder === "" ? -1 : b.folder === "" ? 1 : 0) ||
      (a.index?.order ?? INFINITY) - (b.index?.order ?? INFINITY) ||
      a.folder.localeCompare(b.folder),
  );
  return { sections, order: sections.flatMap((s) => (s.index ? [s.index, ...s.docs] : s.docs)) };
}

/** The sidebar and previous/next links for the Page showing the Doc `current` (none for the index, whose next is the first Doc). */
export function siteLinks(nav: SiteNav, current: string | undefined, href: (doc: NavDoc) => string): Pick<SiteChrome, "sections" | "prev" | "next"> {
  const link = (d: NavDoc) => ({ title: d.title, href: href(d) });
  const at = current === undefined ? -1 : nav.order.findIndex((d) => d.rel === current);
  const next = current === undefined ? nav.order[0] : at < 0 ? undefined : nav.order[at + 1];
  return {
    sections: nav.sections.map((s) => ({
      title: s.title,
      href: s.index ? href(s.index) : undefined,
      current: s.index !== undefined && s.index.rel === current,
      items: s.docs.map((d) => ({ ...link(d), current: d.rel === current })),
    })),
    prev: at > 0 ? link(nav.order[at - 1]!) : undefined,
    next: next ? link(next) : undefined,
  };
}

/** One Doc as search sees it: `url` is relative to the site root the search box links from. */
export interface SearchDoc {
  title: string;
  url: string;
  headings: Heading[];
  /** Rendered content HTML. */
  html: string;
}

/** The search index as a script (`window.__adhdSearch`), not JSON, so it also loads from file://. */
export function searchScript(docs: SearchDoc[]): string {
  const index = docs.map((d) => ({ t: d.title, u: d.url, h: d.headings.map((h) => [h.text, h.id]), x: plainText(d.html).slice(0, 20_000) }));
  return `window.__adhdSearch=${JSON.stringify(index)};\n`;
}

/** `site.editUrl` with `{path}` set to the Doc's path from the project root; none for Docs outside the project. */
export function editLink(template: string | undefined, projectRoot: string, path: string): string | undefined {
  if (!template) return undefined;
  const rel = relative(projectRoot, path);
  if (rel === "" || rel.startsWith(`..${sep}`) || rel.startsWith(sep)) return undefined;
  return template.replaceAll("{path}", rel.split(sep).map(encodeURIComponent).join("/"));
}
