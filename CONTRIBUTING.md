# Contributing to adhd

Thanks for helping. adhd is small on purpose: agents write the content, people make the design once. Contributions that keep it that way are the easiest to merge.

## Ways to help

- **Report a bug or a confusing Page.** Open an issue with the Doc (or the smallest part of it that shows the problem), the command you ran, and what you expected.
- **Contribute a Theme.** A Theme is one YAML file of Tokens; see [docs/themes.md](docs/themes.md) and the checks in [docs/theme-gallery.md](docs/theme-gallery.md).
- **Add or improve a Component.** Read [docs/adding-a-component.md](docs/adding-a-component.md) first. Every Component needs `useWhen`, a working `example`, styles that use semantic Tokens only, and a `markdown()` so the Doc still reads well on GitHub.
- **Improve a Recipe or the skill.** Recipes in `recipes/` shape what agents write. After a change, run `bun src/cli/main.ts skill` to regenerate `skill/SKILL.md`.
- **Run the benchmark** on your agent and share the report; see [docs/benchmark.md](docs/benchmark.md).

Open items live in [GitHub Issues](https://github.com/iamnumberfourrrr/adhd/issues). Comment on one before starting large work, so effort isn't duplicated.

## Develop

You need [Bun](https://bun.sh). Node 22.18+ is optional, to check that the CLI still runs there.

```sh
git clone https://github.com/iamnumberfourrrr/adhd && cd adhd
bun install
bun scripts/install.ts        # links this checkout as `adhd` and the skill into ~/.agents/skills
bun run check                 # typecheck
bun test                      # the suite
adhd serve                    # adhd's own docs, live; /gallery and /playground for Components
```

Before you open a pull request:

- `bun run check` and `bun test` pass, and `adhd check docs/ README.md` reports no errors.
- New behaviour has a test next to the existing ones in `test/`.
- Docs in `docs/` describe what changed. They are adhd Docs: write them with Components and check them.
- Code runs on both Bun and Node: keep runtime-specific calls in `src/runtime.ts`, and use only erasable TypeScript syntax (`tsc` enforces it).
- Words follow [GLOSSARY.md](GLOSSARY.md): a Doc, a Page, a Component, a Theme, a Collection.

## Pull requests

Keep a pull request to one change, explain why in its description, and link the issue it closes. CI runs the typecheck, the suite and a Node smoke test on every pull request.

By contributing you agree that your work is released under the [MIT License](LICENSE), and to follow the [code of conduct](CODE_OF_CONDUCT.md).
