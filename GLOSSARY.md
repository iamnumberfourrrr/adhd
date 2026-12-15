# adhd: Agent Docs, Human Design

A toolkit where agents write documentation as content only and the look comes from human-made design (Themes and Components) instead of styling generated each time.

## Language

### Content

**Doc**:
A source file written by the agent, in Markdown with embedded Components, that renders to a Page. Covers both throwaway explainers and long-lived project documentation.
_Avoid_: HTML file, report, visualization

**Page**:
The rendered, viewable output of a Doc.
_Avoid_: output, HTML, site

**Component**:
A prebuilt, named content block the agent places in a Doc by tag, such as a callout or a comparison. Structure is fixed; appearance comes from the active Theme.
_Avoid_: widget, block, snippet, element

**Collection**:
A named, user-configured location that holds Docs. By default there are two: _project_ (long-lived, committed with the code) and _scratch_ (throwaway, outside the repo).
_Avoid_: folder, root, workspace

**Recipe**:
A skeleton Doc for one kind of document (architecture, decision, plan, code walkthrough, report, runbook, API reference) that tells the agent which Components to use for what. A Recipe is guidance only; a Doc made from it is an ordinary Doc.
_Avoid_: template, doc type, layout

**Status**:
Where a project Doc stands in its life: _draft_, _review_, _stable_ or _outdated_. Optional; scratch Docs have none.
_Avoid_: state, stage, phase

**Chrome**:
Everything on a Page that isn't the Doc's own content: header, table of contents, toggles. Each piece can be switched on or off; its look comes from the Theme like everything else.
_Avoid_: layout, frame, shell

### Appearance

**Theme**:
A named set of Token values. A Theme changes how every Page looks and never changes its structure, so any Doc renders correctly under any Theme.
_Avoid_: style, skin, template, preset

**Token**:
A single named design value (a color, font, spacing step, radius, shadow or density) that Components read their appearance from.
_Avoid_: CSS variable, style constant

**Mode**:
The light or dark variant of a Theme. Every Theme defines both, and a Page follows the reader's system setting unless toggled.
_Avoid_: color scheme, dark theme, light theme

**Gallery**:
A Page that shows every Component once, used to compare Themes and Modes and to pin the one you like.
_Avoid_: showcase, kitchen sink, storybook
