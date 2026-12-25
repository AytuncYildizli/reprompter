#!/bin/bash
# Package reprompter skill for Claude.ai upload
# Excludes repo-level files per Anthropic's Skills Guide:
# "Don't include README.md inside your skill folder"

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(dirname "$SCRIPT_DIR")"
OUT="$REPO_DIR/reprompter-skill.zip"

cd "$REPO_DIR"

rm -f "$OUT"

# A copied install nested inside another git repo would list that repo's files.
# -ef compares the directories themselves, so a symlinked path still matches.
if ! TOPLEVEL="$(git -C "$REPO_DIR" rev-parse --show-toplevel)" || [[ ! "$TOPLEVEL" -ef "$REPO_DIR" ]]; then
  echo "ERROR: not the root of a git repository: $REPO_DIR" >&2
  exit 1
fi

# zip follows symlinks, so a tracked link, or a tracked path under a linked directory,
# would pack a file from outside the tracked tree.
while IFS= read -r -d '' path; do
  while :; do
    if [[ -L "$path" ]]; then
      echo "ERROR: refusing to package symlink: $path" >&2
      exit 1
    fi
    [[ "$path" == */* ]] || break
    path="${path%/*}"
  done
done < <(git -C "$REPO_DIR" ls-files -z)

# Tracked files only: `zip -r .` also packed ignored local files (.env, node_modules/, .cache/).
git -C "$REPO_DIR" -c core.quotePath=false ls-files | zip "$OUT" -@ \
  -x ".github/*" \
  -x ".claude-plugin/*" \
  -x "plugin/*" \
  -x "skills/*" \
  -x "grokbot-plugin/*" \
  -x "README.md" \
  -x "CONTRIBUTING.md" \
  -x "CHANGELOG.md" \
  -x "TESTING.md" \
  -x "LICENSE" \
  -x ".gitignore" \
  -x "assets/demo.*" \
  -x "assets/social-preview.*" \
  -x "scripts/create-past-releases.sh" \
  -x "scripts/package-skill.sh" \
  -x "scripts/*.test.js" \
  -x "benchmarks/*" \
  -x "reprompter-skill.zip"

echo "✅ Packaged to: $OUT"
echo "Contents:"
# BSD head (macOS) does not support negative counts, use sed for portability.
unzip -l "$OUT" | sed '1,3d;$d;$d'
