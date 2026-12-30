#!/usr/bin/env bash
# Builds the iPhone app on this Mac and uploads it to TestFlight, as the TestFlight
# workflow does on Expo's servers: the checks, a signed build of origin/main, the upload.
#
#   scripts/testflight-local.sh               build origin/main and upload it
#   scripts/testflight-local.sh --dry-run     only say what would be built
#   scripts/testflight-local.sh --build-only  build HEAD into dist/, upload nothing
#
# Needs Xcode, CocoaPods, fastlane (`brew install fastlane`) and `eas login`.
# Every build takes a new build number, also one that fails.
set -euo pipefail

dry=false
upload=true
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry=true ;;
    --build-only) upload=false ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

repo=$(git rev-parse --show-toplevel)
cd "$repo"
git fetch -q origin main
sha=$(git rev-parse "$($upload && echo origin/main || echo HEAD)")

for tool in eas fastlane pod xcodebuild; do
  command -v "$tool" >/dev/null || { echo "$tool is not installed (see the top of this script)." >&2; exit 1; }
done
eas whoami >/dev/null 2>&1 || { echo "Not signed in to Expo: run eas login." >&2; exit 1; }
profiles="$HOME/Library/MobileDevice/Provisioning Profiles"
mkdir -p "$profiles"
[ -w "$profiles" ] || { echo "Can't write to $profiles: make yourself its owner." >&2; exit 1; }

echo "Claude Term for iPhone from $(git log -1 --format='%h %s' "$sha")."
$dry && exit 0

# a clean checkout of exactly that commit, whatever state this one is in
tmp=$(mktemp -d)
work="$tmp/app"
cleanup() {
  cd "$repo"
  git worktree remove --force "$work" >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT
git worktree add -q --detach "$work" "$sha"
cd "$work"

npm ci --no-audit --no-fund
npm run typecheck
npm test

# filled in by scripts/local-signing.sh, once the build has fetched its certificate
export XCODE_XCCONFIG_FILE="$tmp/signing.xcconfig"
touch "$XCODE_XCCONFIG_FILE"
# CocoaPods fails without a UTF-8 locale
export LOCAL_SIGNING=1 LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
ipa="$tmp/claude-term-companion.ipa"
eas build -p ios --profile production --local --non-interactive --output "$ipa"

unzip -q "$ipa" -d "$tmp/ipa"
app=$(echo "$tmp"/ipa/Payload/*.app)
codesign --verify --deep --strict "$app"
build=$(/usr/libexec/PlistBuddy -c 'Print CFBundleVersion' "$app/Info.plist")

if ! $upload; then
  mkdir -p "$repo/dist"
  cp "$ipa" "$repo/dist/claude-term-companion-$build.ipa"
  echo "Built dist/claude-term-companion-$build.ipa; nothing uploaded."
  exit 0
fi

unset XCODE_XCCONFIG_FILE LOCAL_SIGNING
eas submit -p ios --profile production --path "$ipa" --non-interactive --wait
echo "Uploaded build $build. Apple processes it for some minutes before TestFlight shows it."
