#!/usr/bin/env bash
# First publish of every package (RELEASING.md). Run it once, by hand, while logged in to npm.
#
# Why by hand: npm only lets you trust a GitHub workflow for a package that already exists. After this script,
# add a trusted publisher to each package on npmjs.com (repo gautampachnanda101/backstage-plugins, workflow
# release.yml). From then on, a merged version bump on main publishes through .github/workflows/release.yml
# with no token, exactly like the agent-skills repository.
#
# It publishes whatever version each package.json holds (0.0.0 today), so the later bump to 0.0.1 is a real increase.
# Packages that are already on npm at that version are skipped. Published versions can never be reused.
#
# Usage:  scripts/bootstrap-publish.sh            # build, pack, show what it would publish, ask, then publish
#         scripts/bootstrap-publish.sh --dry-run  # build, pack and run `npm publish --dry-run`; publishes nothing
set -euo pipefail

cd "$(dirname "$0")/.."
YARN="node .yarn/releases/yarn-4.19.0.cjs"
SCOPE="@gpachnanda"
# dependency order: libraries first, then backends, then the frontends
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
DRY=0
[[ "${1:-}" == "--dry-run" ]] && DRY=1

if ! command -v npm >/dev/null; then echo "npm is not on your PATH" >&2; exit 1; fi
if [[ "$DRY" == 0 ]]; then
  if ! who=$(npm whoami 2>/dev/null); then
    echo "You are not logged in to npm. Run 'npm login' first, then run this script again." >&2
    exit 1
  fi
  echo "Logged in to npm as: $who"
fi

command -v asdf >/dev/null && export PATH="$HOME/.asdf/shims:$PATH"
echo "Node $(node -v)"
$YARN install --immutable
$YARN tsc
$YARN build:all

OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
declare -a TODO=()
for p in "${PACKAGES[@]}"; do
  name="$SCOPE/$p"
  dir=$(grep -l "\"name\": \"$name\"" plugins/*/package.json | head -1 | xargs dirname)
  version=$(node -p "require('./$dir/package.json').version")
  if npm view "$name@$version" version >/dev/null 2>&1; then
    echo "skip   $name@$version (already on npm)"
    continue
  fi
  # yarn pack swaps in the published entry points and turns workspace: ranges into real versions
  $YARN workspace "$name" pack --out "$OUT/$p.tgz" >/dev/null
  TODO+=("$p:$name@$version")
  echo "packed $name@$version"
done

if [[ "${#TODO[@]}" == 0 ]]; then echo "Nothing to publish."; exit 0; fi

if [[ "$DRY" == 1 ]]; then
  for t in "${TODO[@]}"; do npm publish "$OUT/${t%%:*}.tgz" --dry-run --access public >/dev/null && echo "dry run ok: ${t#*:}"; done
  echo "Dry run finished. Nothing was published."
  exit 0
fi

echo
echo "About to publish, in this order:"
for t in "${TODO[@]}"; do echo "  ${t#*:}"; done
read -r -p "Publish these to npmjs.com as $who? A published version can never be reused. [y/N] " ok
[[ "$ok" == "y" ]] || { echo "Cancelled. Nothing was published."; exit 1; }

for t in "${TODO[@]}"; do
  npm publish "$OUT/${t%%:*}.tgz" --access public
  echo "published ${t#*:}"
done

cat <<EOF

Done. Next, on npmjs.com, for each of the packages: Settings, Trusted Publisher, GitHub Actions:
  repository  gautampachnanda101/backstage-plugins
  workflow    release.yml
Then merge the pull request, and bump versions with 'yarn changeset version' in a reviewed pull request.
EOF
