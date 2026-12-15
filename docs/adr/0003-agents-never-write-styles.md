# Agents never write styles

The whole point of adhd is that the agent spends no tokens on appearance. So a Doc may contain raw HTML when no Component fits, but `adhd check` rejects `<style>` elements, `style=` attributes and hardcoded colors; only the documented Token-backed utility classes are allowed. When raw HTML keeps reappearing, a person adds a new Component; agents do not write Components.

## Considered Options

- **Agent-written project-local Components**: the system grows by itself, but the quality goes unreviewed and styling work drifts back to the agent.
- **No restrictions**: reintroduces the token waste and inconsistent looks this project exists to remove.
