/**
 * Mermaid sizes a sequence note over two or more participants by the span between their
 * lifelines, not by its text, so a long note's text runs out of its box (Mermaid 13 measures the
 * text correctly; it just does not use the width there). This extension grows such a note about
 * its middle to hold its text with Mermaid's own inset, widens every frame (`loop`, `alt`, …)
 * around it to match, and widens the drawing to keep it all in view.
 */
import type { ExtensionPlugin } from "mermaid";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface SequenceLayout {
  notes: (Box & { label: Box })[];
  fragments: (Box & { depth: number; tab: Box })[];
  bounds: Box;
}

/** Mermaid's sequence defaults (adhd sets no `sequence` config): text inset in a note, a frame's room around what it holds, the margin around the drawing. */
const NOTE_MARGIN_X = 10;
const FRAME_MARGIN_X = 10;
const DIAGRAM_MARGIN_X = 50;

const within = (inner: Box, outer: Box) => inner.y >= outer.y && inner.y + inner.height <= outer.y + outer.height;

export const fitNotes: ExtensionPlugin = {
  id: "adhd-fit-notes",
  postLayout(laidOut) {
    if (laidOut.kind !== "custom" || laidOut.diagram !== "sequence" || laidOut.units !== "px") return laidOut;
    const layout = laidOut.layout as SequenceLayout;
    const grown: Box[] = [];
    const notes = layout.notes.map((note) => {
      const width = note.label.width + 2 * NOTE_MARGIN_X;
      if (width <= note.width) return note;
      const x = note.x - (width - note.width) / 2;
      const out = { ...note, x, width, label: { ...note.label, x: x + NOTE_MARGIN_X } };
      grown.push(out);
      return out;
    });
    if (grown.length === 0) return laidOut;
    // Innermost frames first, so an outer frame holds the inner frames as they grew.
    const fragments = [...layout.fragments];
    const order = fragments.map((_, i) => i).sort((a, b) => fragments[b]!.depth - fragments[a]!.depth);
    for (const i of order) {
      const f = fragments[i]!;
      const inside = grown.filter((g) => within(g, f));
      if (inside.length === 0) continue;
      const left = Math.min(f.x, ...inside.map((g) => g.x - FRAME_MARGIN_X));
      const right = Math.max(f.x + f.width, ...inside.map((g) => g.x + g.width + FRAME_MARGIN_X));
      if (left === f.x && right === f.x + f.width) continue;
      const out = { ...f, x: left, width: right - left, tab: { ...f.tab, x: f.tab.x + left - f.x } };
      fragments[i] = out;
      grown.push(out);
    }
    const left = Math.min(layout.bounds.x, ...grown.map((g) => g.x - DIAGRAM_MARGIN_X));
    const right = Math.max(layout.bounds.x + layout.bounds.width, ...grown.map((g) => g.x + g.width + DIAGRAM_MARGIN_X));
    const bounds = { ...layout.bounds, x: left, width: right - left };
    return { ...laidOut, layout: { ...layout, notes, fragments, bounds } };
  },
};
