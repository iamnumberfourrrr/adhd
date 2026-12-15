---
title: Agents never write styles
summary: Agents spend no tokens on appearance; check rejects raw styling, and new looks come from people adding Components.
status: stable
---

# Agents never write styles

<x-tldr>
The agent spends no tokens on appearance. `adhd check` rejects `<style>`, `style=` and hardcoded colors, and when raw HTML keeps reappearing, a person adds a Component.
</x-tldr>

## Considered options

<x-proscons option="Agent-written project-local Components">
+ The system grows by itself
- Quality goes unreviewed
- Styling work drifts back to the agent
</x-proscons>

<x-proscons option="No restrictions">
- Reintroduces the token waste and inconsistent looks this project exists to remove
</x-proscons>

## Decision

<x-decision chosen="Agents write content only; styling comes from Components and Tokens" status="accepted">
A Doc may contain raw HTML when no Component fits, but `adhd check` rejects `<style>` elements, `style=` attributes and hardcoded colors; only the documented Token-backed utility classes are allowed. When raw HTML keeps reappearing, a person adds a new Component; agents do not write Components.
</x-decision>
