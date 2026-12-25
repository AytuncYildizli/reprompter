#!/usr/bin/env bash
# Create GitHub Releases for all versions in CHANGELOG.md
# Run once after merging. Requires: gh CLI with repo write access.
# Usage: ./scripts/create-past-releases.sh [--dry-run]
#
# NOTE: Tags must already exist pointing to the correct commits.
# This script will NOT create tags — it only creates GitHub Releases.
# Create tags manually first:
#   git tag v5.0.0 <commit-hash>
#   git tag v6.0.0 <commit-hash>
#   git push origin --tags

set -euo pipefail

# The count tells "no arguments" from one empty argument, such as an unset "$FLAG".
case "$#:$*" in
  0:) DRY_RUN=false ;;
  1:--dry-run) DRY_RUN=true ;;
  *) echo "Unknown arguments: $* (usage: $0 [--dry-run])" >&2; exit 2 ;;
esac

CHANGELOG="CHANGELOG.md"
VERSIONS=$(grep -E -o '^## v[0-9]+\.[0-9]+\.[0-9]+' "$CHANGELOG" | sed 's/^## v//')
FIRST_VERSION=$(echo "$VERSIONS" | head -n 1)
FAILED=0

for VERSION in $VERSIONS; do
  TAG="v${VERSION}"

  # Safety: skip if tag doesn't exist (don't create tags on HEAD).
  # A bare "$TAG" would also match a branch of that name.
  if ! git rev-parse --verify --quiet "refs/tags/$TAG" >/dev/null; then
    echo "⚠️  Tag $TAG not found — skipping (create it manually on the correct commit first)"
    continue
  fi

  # Extract notes using awk with -v to avoid escaping issues
  NOTES_FILE=$(mktemp)
  awk -v ver="$VERSION" '
    /^## v[0-9]/ { if (found) exit; found = ($2 == ("v" ver)); next }
    found { print }
  ' "$CHANGELOG" > "$NOTES_FILE"

  if [ ! -s "$NOTES_FILE" ]; then
    echo "Release ${TAG}" > "$NOTES_FILE"
  fi

  FLAGS=""
  [ "$VERSION" = "$FIRST_VERSION" ] && FLAGS="--latest"

  if $DRY_RUN; then
    echo "=== $TAG $FLAGS ==="
    head -n 3 "$NOTES_FILE"
    echo "---"
  elif gh release view "$TAG" >/dev/null 2>&1; then
    echo "⚠️  Release $TAG already exists — skipping"
  else
    echo "Creating release $TAG..."
    if ! gh release create "$TAG" --verify-tag --title "$TAG" --notes-file "$NOTES_FILE" $FLAGS; then
      echo "  ❌ Could not create release $TAG" >&2
      FAILED=$((FAILED + 1))
    fi
  fi

  rm -f "$NOTES_FILE"
done
if [ "$FAILED" -gt 0 ]; then
  echo "$FAILED release(s) could not be created." >&2
  exit 1
fi
echo "Done!"
