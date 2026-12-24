#!/usr/bin/env bash
# Manual operator release only. No auto-trigger or secret configuration.
set -euo pipefail
usage() { echo "Usage: bash scripts/release_site.sh FULL_COMMIT [--branch=release/NAME] [--check|--deploy]"; exit 2; }
test "$#" -ge 1 && test "$#" -le 3 || usage
sha="$1"
shift
mode=--check
branch=main
for option in "$@"; do
  case "$option" in
    --check|--deploy) mode="$option" ;;
    --branch=*) branch="${option#--branch=}" ;;
    *) usage ;;
  esac
done
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "Use a full commit SHA"; exit 2; }
# Only main, or an explicitly named release/ branch. Never a feature branch.
[[ "$branch" == main || "$branch" =~ ^release/[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || { echo "Branch must be main or release/NAME"; exit 2; }
# A release branch must contain the live commit, so it cannot roll the site back.
require_live_ancestor() {
  [[ "$branch" != main ]] || return 0
  local live
  live="$(curl -fsS --max-time 15 -H 'Cache-Control: no-cache' https://www.lvrobotics.org/release.json | python3 -c 'import json,sys; m=json.load(sys.stdin); print(m["commit"] if m.get("application")=="lv-robotics" else "")')" || { echo "Cannot read the live release; refusing"; return 1; }
  [[ "$live" =~ ^[0-9a-f]{40}$ ]] || { echo "Live release is not a known commit; refusing"; return 1; }
  git merge-base --is-ancestor "$live" "$sha" 2>/dev/null || { echo "Release branch does not contain live commit $live; refusing"; return 1; }
  echo "Live now: $live"
  echo "Files this release changes:"
  git diff --stat "$live" "$sha"
}
cd "$(git rev-parse --show-toplevel)"
origin="$(git remote get-url origin)"
case "$origin" in
  https://github.com/ugobe007/LV-Robotics|https://github.com/ugobe007/LV-Robotics.git|git@github.com:ugobe007/LV-Robotics.git|ssh://git@github.com/ugobe007/LV-Robotics.git) ;;
  *) echo "Wrong repository; refusing"; exit 1 ;;
esac
current="$(git ls-remote --exit-code origin "refs/heads/$branch" | cut -f1)"
[[ "$current" == "$sha" ]] || { echo "Expected SHA is not current remote $branch; refusing"; exit 1; }
git cat-file -e "$sha^{commit}"
require_live_ancestor || exit 1
git show "$sha:fly.toml" | grep -Eq "^app = ['\"]lv-robotics['\"]$" || { echo "Fly target mismatch"; exit 1; }
git show "$sha:Dockerfile" | grep -q 'ARG LV_RELEASE_SHA' || { echo "Release provenance missing"; exit 1; }
command -v flyctl >/dev/null || { echo "flyctl required"; exit 1; }
flyctl status -a lv-robotics
flyctl releases -a lv-robotics
flyctl certs check www.lvrobotics.org -a lv-robotics
flyctl certs check lvrobotics.org -a lv-robotics
echo "Verified repository target: ugobe007/LV-Robotics $branch @ $sha"
if [[ "$mode" != --deploy ]]; then
  echo "READ-ONLY PREFLIGHT COMPLETE. No deployment. Review release history, machine status and domain checks."
  exit 0
fi
echo "This will release the specified GitHub $branch commit to the existing production app lv-robotics."
read -r -p "Type lv-robotics $sha to confirm: " confirmation
[[ "$confirmation" == "lv-robotics $sha" ]] || { echo "Cancelled"; exit 1; }
# Recheck the remote branch and live release after approval, then export only tracked files from the selected SHA.
[[ "$(git ls-remote --exit-code origin "refs/heads/$branch" | cut -f1)" == "$sha" ]] || { echo "$branch moved; repeat review"; exit 1; }
require_live_ancestor >/dev/null || { echo "Live site changed or could not be read; repeat review"; exit 1; }
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
git archive "$sha" | tar -x -C "$scratch"
(cd "$scratch" && flyctl deploy --app lv-robotics --config fly.toml --build-arg "LV_RELEASE_SHA=$sha")
python3 "$scratch/scripts/verify_release.py" --commit "$sha"
