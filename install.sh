#!/bin/sh
# Install adhd (Agent Docs, Human Design) for the current user, with Bun or with Node and npm.
#
#   curl -fsSL https://raw.githubusercontent.com/iamnumberfourrrr/adhd/main/install.sh | sh
#
# Re-run it to update. Settings, all optional, as environment variables:
#   ADHD_RUNTIME       bun or node. Default: bun when it is installed, else node.
#   ADHD_REF           Branch or tag to install. Default: main.
#   ADHD_INSTALL_DIR   Where adhd's files go. Default: ~/.adhd/app.
#   ADHD_BIN_DIR       Where the `adhd` command goes. Default: ~/.local/bin.
#   AGENTS_SKILLS_DIR  Where the agent skill is linked. Default: ~/.agents/skills.
#   ADHD_SOURCE        A local checkout to install from instead of downloading.
#
# To uninstall: rm -rf ~/.adhd/app ~/.local/bin/adhd ~/.agents/skills/adhd
set -eu

REPO="iamnumberfourrrr/adhd"
REF="${ADHD_REF:-main}"
APP="${ADHD_INSTALL_DIR:-$HOME/.adhd/app}"
BIN_DIR="${ADHD_BIN_DIR:-$HOME/.local/bin}"
SKILLS_DIR="${AGENTS_SKILLS_DIR:-$HOME/.agents/skills}"
NODE_MIN_MAJOR=22
NODE_MIN_MINOR=18

say() { printf 'adhd: %s\n' "$*"; }
die() { printf 'adhd: %s\n' "$*" >&2; exit 1; }
has() { command -v "$1" >/dev/null 2>&1; }

node_ok() {
  has node || return 1
  v=$(node -p 'process.versions.node' 2>/dev/null) || return 1
  major=${v%%.*}
  rest=${v#*.}
  minor=${rest%%.*}
  [ "$major" -gt "$NODE_MIN_MAJOR" ] || { [ "$major" -eq "$NODE_MIN_MAJOR" ] && [ "$minor" -ge "$NODE_MIN_MINOR" ]; }
}

# 1. Pick the runtime.
runtime="${ADHD_RUNTIME:-}"
if [ -z "$runtime" ]; then
  if has bun; then runtime=bun
  elif has node; then runtime=node
  else
    die "needs Bun (https://bun.sh) or Node.js $NODE_MIN_MAJOR.$NODE_MIN_MINOR+ with npm (https://nodejs.org). Install one, then run this again."
  fi
fi
case "$runtime" in
  bun) has bun || die "ADHD_RUNTIME=bun, but bun is not on PATH" ;;
  node)
    node_ok || die "needs Node.js $NODE_MIN_MAJOR.$NODE_MIN_MINOR or newer (found: $(node -v 2>/dev/null || echo none)). Update Node, or install Bun (https://bun.sh)."
    has npm || die "needs npm next to Node"
    ;;
  *) die "ADHD_RUNTIME must be bun or node, not \"$runtime\"" ;;
esac

# 2. Fetch adhd into a fresh folder, then swap it in, so a failed update leaves the old install working.
mkdir -p "$(dirname "$APP")"
staging="$APP.new.$$"
rm -rf "$staging"
trap 'rm -rf "$staging" "$staging.tar.gz"' EXIT INT TERM
if [ -n "${ADHD_SOURCE:-}" ]; then
  say "copying $ADHD_SOURCE"
  mkdir -p "$staging"
  (cd "$ADHD_SOURCE" && tar -cf - --exclude=./node_modules --exclude=./.git --exclude=./dist .) | (cd "$staging" && tar -xf -)
elif has git; then
  say "downloading $REPO@$REF"
  git clone --quiet --depth 1 --branch "$REF" "https://github.com/$REPO.git" "$staging" || die "could not download $REPO@$REF"
  rm -rf "$staging/.git"
elif has curl; then
  say "downloading $REPO@$REF"
  curl -fsSL "https://codeload.github.com/$REPO/tar.gz/$REF" -o "$staging.tar.gz" || die "could not download $REPO@$REF"
  mkdir -p "$staging"
  tar -xzf "$staging.tar.gz" -C "$staging" --strip-components=1
else
  die "needs git or curl to download adhd"
fi

# 3. Install its dependencies with the chosen runtime.
say "installing dependencies with $runtime"
if [ "$runtime" = bun ]; then
  (cd "$staging" && bun install --production --silent) || die "bun install failed"
else
  (cd "$staging" && npm install --omit=dev --no-audit --no-fund --no-update-notifier --loglevel=error >/dev/null) || die "npm install failed"
fi

rm -rf "$APP"
mv "$staging" "$APP"

# 4. The `adhd` command: a small script that runs the CLI with the chosen runtime.
mkdir -p "$BIN_DIR"
bin="$BIN_DIR/adhd"
if [ "$runtime" = bun ]; then
  run_with="bun"
else
  run_with="node"
fi
cat >"$bin" <<EOF
#!/bin/sh
# Installed by adhd's install.sh. Re-run the installer to update or to switch runtime.
exec $run_with "$APP/src/cli/main.ts" "\$@"
EOF
chmod +x "$bin"

# 5. Link the agent skill, unless something that is not our link is already there.
mkdir -p "$SKILLS_DIR"
skill="$SKILLS_DIR/adhd"
if [ -L "$skill" ] || [ ! -e "$skill" ]; then
  rm -f "$skill"
  ln -s "$APP/skill" "$skill"
  say "linked the agent skill: $skill"
else
  say "skipped the agent skill: $skill exists and is not a link (move it away and re-run)"
fi

"$bin" --help >/dev/null 2>&1 || die "installed, but \`$bin --help\` failed; run it to see why"
say "installed adhd ($runtime) in $APP"
case ":$PATH:" in
  *":$BIN_DIR:"*) say "run: adhd serve" ;;
  *) say "add $BIN_DIR to your PATH, for example: echo 'export PATH=\"$BIN_DIR:\$PATH\"' >> ~/.profile"
     say "then run: adhd serve" ;;
esac
