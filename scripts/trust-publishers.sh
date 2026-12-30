#!/usr/bin/env bash
# Adds the npm trusted publisher (GitHub Actions, release.yml) to each of the packages (RELEASING.md).
# Run it once, by hand, while logged in to npm ('npm login'). It needs your npm login (and 2FA), so CI cannot do it.
# Packages that already have a trusted publisher are left alone.
#
# Usage:  scripts/trust-publishers.sh --dry-run   # show what it would do, change nothing
#         scripts/trust-publishers.sh             # create the trusted publishers
set -euo pipefail

cd "$(dirname "$0")/.."
SCOPE="@gpachnanda"
REPO="gautampachnanda101/backstage-plugins"
WORKFLOW="release.yml"
PACKAGES=(
  plugin-decision-records-common
  plugin-decision-records-node
  plugin-cbom-common
  plugin-cbom-backend
  plugin-topologue-common
  plugin-topologue-backend
  plugin-org-units-common
  plugin-decision-records-backend
  plugin-decision-records-backend-module-confluence
  plugin-decision-records-backend-module-diagram-renderer
  plugin-org-units-backend
  plugin-catalog-backend-module-decision-records
  plugin-tech-insights-backend-module-decision-records
  plugin-decision-records
  plugin-cbom
  plugin-topologue
  plugin-org-units
  plugin-search-backend-module-decision-records
)
DRY=()
[[ "${1:-}" == "--dry-run" ]] && DRY=(--dry-run)

command -v asdf >/dev/null && export PATH="$HOME/.asdf/shims:$PATH"
npm trust --help >/dev/null 2>&1 || { echo "This npm has no 'npm trust'. Upgrade npm (11.10 or later)." >&2; exit 1; }
if [[ "${#DRY[@]}" == 0 ]]; then
  who=$(npm whoami 2>/dev/null) || { echo "You are not logged in to npm. Run 'npm login' first." >&2; exit 1; }
  echo "Logged in to npm as: $who"
fi

fail=0
for p in "${PACKAGES[@]}"; do
  name="$SCOPE/$p"
  if npm trust list "$name" 2>/dev/null | grep -q "$REPO"; then
    echo "skip   $name (already trusts $REPO)"
    continue
  fi
  if npm trust github "$name" --repo "$REPO" --file "$WORKFLOW" --allow-publish --allow-stage-publish --yes ${DRY[@]+"${DRY[@]}"}; then
    echo "ok     $name"
  else
    echo "FAILED $name" >&2
    fail=1
  fi
done

[[ "$fail" == 0 ]] || { echo "Some packages failed. Fix them and run this again; finished ones are skipped." >&2; exit 1; }
echo
echo "Done. Re-run the failed Release job on GitHub, or merge a version bump, and the workflow publishes with no token."
