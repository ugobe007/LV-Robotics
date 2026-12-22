#!/usr/bin/env bash
# Manual operator release only. No auto-trigger or secret configuration.
set -euo pipefail
test "$#" -ge 1 && test "$#" -le 2 || { echo "Usage: bash scripts/release_site.sh FULL_COMMIT [--deploy]"; exit 2; }
sha="$1"
mode="${2:---check}"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "Use a full commit SHA"; exit 2; }
[[ "$mode" == --check || "$mode" == --deploy ]] || exit 2
cd "$(git rev-parse --show-toplevel)"
origin="$(git remote get-url origin)"
case "$origin" in
  https://github.com/ugobe007/LV-Robotics|https://github.com/ugobe007/LV-Robotics.git|git@github.com:ugobe007/LV-Robotics.git|ssh://git@github.com/ugobe007/LV-Robotics.git) ;;
  *) echo "Wrong repository; refusing"; exit 1 ;;
esac
current="$(git ls-remote --exit-code origin refs/heads/main | cut -f1)"
[[ "$current" == "$sha" ]] || { echo "Expected SHA is not current remote main; refusing"; exit 1; }
git cat-file -e "$sha^{commit}"
git show "$sha:fly.toml" | grep -Eq "^app = ['\"]lv-robotics['\"]$" || { echo "Fly target mismatch"; exit 1; }
git show "$sha:Dockerfile" | grep -q 'ARG LV_RELEASE_SHA' || { echo "Release provenance missing"; exit 1; }
command -v flyctl >/dev/null || { echo "flyctl required"; exit 1; }
flyctl status -a lv-robotics
flyctl releases -a lv-robotics
flyctl certs check www.lvrobotics.org -a lv-robotics
flyctl certs check lvrobotics.org -a lv-robotics
echo "Verified repository target: ugobe007/LV-Robotics main @ $sha"
if [[ "$mode" != --deploy ]]; then
  echo "READ-ONLY PREFLIGHT COMPLETE. No deployment. Review release history, machine status and domain checks."
  exit 0
fi
echo "This will release the specified GitHub main commit to the existing production app lv-robotics."
read -r -p "Type lv-robotics $sha to confirm: " confirmation
[[ "$confirmation" == "lv-robotics $sha" ]] || { echo "Cancelled"; exit 1; }
# Recheck remote main after user approval, then export only tracked files from the selected SHA.
[[ "$(git ls-remote --exit-code origin refs/heads/main | cut -f1)" == "$sha" ]] || { echo "Main moved; repeat review"; exit 1; }
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
git archive "$sha" | tar -x -C "$scratch"
(cd "$scratch" && flyctl deploy --app lv-robotics --config fly.toml --build-arg "LV_RELEASE_SHA=$sha")
python3 "$scratch/scripts/verify_release.py" --commit "$sha"
