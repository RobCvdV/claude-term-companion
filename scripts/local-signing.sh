#!/usr/bin/env bash
# Build hook, only for scripts/testflight-local.sh. This Mac's keychain and Expo each
# have a distribution certificate of the same name, and Xcode picks one by name: point
# it at the one in Expo's profile by fingerprint, for the archive and for the export.
set -euo pipefail
[ "${LOCAL_SIGNING:-}" = 1 ] || exit 0

bundle=$(node -p "require('./app.json').expo.ios.bundleIdentifier")
team=$(node -p "require('./app.json').expo.ios.appleTeamId")
field() { security cms -D -i "$profile" 2>/dev/null | plutil -extract "$1" raw -o - - 2>/dev/null; }

# the build has just installed it, so the newest one for this app
found=
while IFS= read -r profile; do
  if [ "$(field Entitlements.application-identifier)" = "$team.$bundle" ]; then
    found=1
    break
  fi
done < <(ls -t "$HOME/Library/MobileDevice/Provisioning Profiles"/*.mobileprovision)
[ -n "$found" ] || { echo "No provisioning profile for $bundle." >&2; exit 1; }

uuid=$(field UUID)
cert=$(field DeveloperCertificates.0 | base64 -d | shasum | cut -d' ' -f1 | tr a-f A-F)
[ ${#cert} = 40 ] || { echo "No certificate in $profile." >&2; exit 1; }
echo "Signing with certificate $cert of profile $(field Name)."

cat > "$XCODE_XCCONFIG_FILE" <<EOF
CODE_SIGN_IDENTITY = $cert
CODE_SIGN_IDENTITY[sdk=iphoneos*] = $cert
EOF

# Expo keeps a Gymfile that is already there
cat > ios/Gymfile <<EOF
suppress_xcode_output(true)
clean(false)
scheme("$(basename ios/*.xcworkspace .xcworkspace)")
configuration("Release")
export_options({
  method: "app-store-connect",
  signingStyle: "manual",
  teamID: "$team",
  signingCertificate: "$cert",
  provisioningProfiles: { "$bundle" => "$uuid" }
})
disable_xcpretty(true)
derived_data_path("./build")
output_directory("./build")
EOF
