---
title: GitHub Action
order: 3.5
summary: The adhd GitHub Action checks and builds a repo's Docs and uploads the site; an example workflow runs it on every pull request and comments with the download link.
status: draft
---

# GitHub Action

<x-tldr>
`action.yml` at the root of the adhd repo is a composite GitHub Action. It installs Bun, runs `adhd check` and `adhd build`, and uploads the built site as a workflow artifact. The example workflow below runs it on every pull request that touches the docs and keeps one comment on the pull request up to date with the artifact's link.
</x-tldr>

## What the action does

The action runs four steps in the folder you give it:

1. Installs Bun with `oven-sh/setup-bun`, then adhd's dependencies from the action's own folder.
2. Runs `adhd check` on every Collection. Any error fails the job, and each problem prints as `file:line:col: severity: message [code]`.
3. Runs `adhd build`, for every Collection but scratch, or for the one Collection or Doc in `target`.
4. Uploads the output with `actions/upload-artifact`.

`ADHD_HOME` points at the runner's temporary folder, so the job never reads a home config. The project's `.adhd.yaml` still applies.

<x-schema title="Inputs">
working-directory?: string — Folder to run adhd in. Default `.`.
target?: string — A Collection name or a `.md` Doc to build. Empty builds every Collection but scratch. Default empty.
out?: string — Build output, relative to `working-directory`: a folder for Collections, an `.html` file for a Doc. Default `dist/adhd`.
artifact-name?: string — Name of the uploaded artifact. Default `adhd-docs`.
retention-days?: string — Days GitHub keeps the artifact. Default `7`.
bun-version?: string — Bun version to install. Default `latest`.
</x-schema>

<x-schema title="Outputs">
out: string — Absolute path of the build output on the runner.
artifact-id: string — ID of the uploaded artifact.
artifact-url: string — The artifact's download page.
</x-schema>

The artifact holds one folder per Collection, each a static site: download it, unzip it and open `index.html`. To put a site at a public address instead, run [`adhd publish`](cli.md#publish).

## Example: build docs on every pull request

Save this as `.github/workflows/docs.yml` in the repo whose docs you want built. `iamnumberfourrrr/adhd@main` is adhd's own repository; pin a commit or tag instead of `main` if you want builds that never change under you.

<x-code lang="yaml" title=".github/workflows/docs.yml">
name: Docs
on:
  pull_request:
    paths:
      - "docs/**"
      - ".adhd.yaml"

permissions:
  contents: read
  pull-requests: write

jobs:
  docs:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Check and build the docs
        id: adhd
        uses: iamnumberfourrrr/adhd@main
        with:
          artifact-name: docs-pr-${{ github.event.pull_request.number }}

      - name: Comment with the preview link
        # A pull request from a fork gets a read-only token, so it cannot comment.
        if: github.event.pull_request.head.repo.full_name == github.repository
        uses: actions/github-script@v7
        env:
          ARTIFACT_URL: ${{ steps.adhd.outputs.artifact-url }}
        with:
          script: |
            const marker = "<!-- adhd-docs-preview -->";
            const body = [
              marker,
              `**Docs built** for ${context.sha.slice(0, 7)}.`,
              "",
              `[Download the site](${process.env.ARTIFACT_URL}), unzip it and open \`index.html\` in a Collection's folder.`,
            ].join("\n");
            const { owner, repo } = context.repo;
            const issue_number = context.issue.number;
            const comments = await github.paginate(github.rest.issues.listComments, { owner, repo, issue_number });
            const mine = comments.find((c) => c.user?.type === "Bot" && c.body?.includes(marker));
            if (mine) await github.rest.issues.updateComment({ owner, repo, comment_id: mine.id, body });
            else await github.rest.issues.createComment({ owner, repo, issue_number, body });
</x-code>

The comment step finds its earlier comment by the hidden marker and edits it, so a pull request has one docs comment however many times it is pushed. When `adhd check` fails, the job fails before the comment step, and the pull request's checks show the errors.

<x-callout kind="note" title="Pull requests from forks">
GitHub gives workflows on fork pull requests a read-only token, so the `if:` skips the comment there. The check and the artifact still run. Do not switch to `pull_request_target` to get a write token: that event runs with the base repository's secrets, and this job builds the pull request's files.
</x-callout>

## Related

- [CLI reference](cli.md) describes `check`, `build` and `publish`.
- [Configuration](config.md) lists the `.adhd.yaml` keys the action reads.
