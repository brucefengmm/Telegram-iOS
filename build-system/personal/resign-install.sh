#!/bin/bash
# Re-sign an unsigned Telegram IPA (from the cloud unsigned-CI workflow) with the
# personal development certificate, and optionally install it on a registered iPhone.
#
# Usage:
#   resign-install.sh <unsigned.ipa> [device-udid]
#     With a device UDID: re-sign + install.
#     Without:            re-sign only, print the signed .ipa path.
#
# Requirements (all present on this Mac):
#   - Apple Development certificate in the login keychain
#   - 7 development provisioning profiles in ~/telegram-codesigning/profiles/
#     (Telegram/Share/NotificationContent/NotificationService/Widget/Intents/BroadcastUpload)
set -euo pipefail

IPA=${1:?usage: resign-install.sh <unsigned.ipa> [device-udid]}
UDID=${2:-}
TEAM=D7A8G8U3NT
PROFILES=$HOME/telegram-codesigning/profiles
IDENTITY=$(security find-identity -v -p codesigning | grep "Apple Development" | head -1 | awk '{print $2}')
if [[ -z "$IDENTITY" ]]; then
  echo "ERROR: no Apple Development identity in the keychain" >&2
  exit 1
fi
echo "signing identity: $IDENTITY"

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
unzip -q "$IPA" -d "$WORK"
APP=$(find "$WORK/Payload" -maxdepth 1 -type d -name "*.app" | head -1)
if [[ -z "$APP" ]]; then echo "ERROR: no .app in the ipa" >&2; exit 1; fi
# Extension bundle ids are the main bundle id plus a suffix (".Share" etc.);
# read the real one from the archive instead of assuming a prefix.
MAIN_BID=$(defaults read "$APP/Info" CFBundleIdentifier)
echo "main bundle id: $MAIN_BID"

# profile lookup: bundle-id suffix → development profile file
profile_for() {
  case "$1" in
    "")                      echo "$PROFILES/Telegram.mobileprovision" ;;
    ".Share")                echo "$PROFILES/Share.mobileprovision" ;;
    ".NotificationContent")  echo "$PROFILES/NotificationContent.mobileprovision" ;;
    ".NotificationService")  echo "$PROFILES/NotificationService.mobileprovision" ;;
    ".Widget")               echo "$PROFILES/Widget.mobileprovision" ;;
    ".SiriIntents")          echo "$PROFILES/Intents.mobileprovision" ;;
    ".BroadcastUpload")      echo "$PROFILES/BroadcastUpload.mobileprovision" ;;
    *) echo "" ;;
  esac
}

# extract the Entitlements dict from a provisioning profile into a plist file
entitlements_from_profile() {
  security cms -D -i "$1" | python3 -c '
import sys, plistlib
d = plistlib.loads(sys.stdin.buffer.read())
ent = d.get("Entitlements", {})
ent = {k: v for k, v in ent.items() if k != "keychain-access-groups"}
plistlib.dump(ent, sys.stdout.buffer)
' > "$2"
}

sign_bundle() { # $1 = bundle directory, $2 = profile file ("" = no entitlements)
  local bundle="$1" profile="$2"
  # nested frameworks first (no entitlements)
  local fw
  for fw in "$bundle"/Frameworks/*.framework "$bundle"/Frameworks/*.dylib; do
    [[ -e "$fw" ]] || continue
    codesign -f -s "$IDENTITY" "$fw" 2>/dev/null || true
  done
  local ent_args=()
  if [[ -n "$profile" ]]; then
    local ent="$WORK/ent-$(basename "$bundle").plist"
    entitlements_from_profile "$profile" "$ent"
    ent_args=(--entitlements "$ent")
    cp "$profile" "$bundle/embedded.mobileprovision"
  fi
  codesign -f -s "$IDENTITY" "${ent_args[@]}" --generate-entitlement-der "$bundle"
  echo "signed: $(basename "$bundle")"
}

# --- sign extensions (PlugIns/*.appex), each with its matching profile ---
for appex in "$APP"/PlugIns/*.appex; do
  [[ -e "$appex" ]] || continue
  bid=$(defaults read "$appex/Info" CFBundleIdentifier 2>/dev/null || /usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$appex/Info.plist" 2>/dev/null)
  suffix=${bid#"$MAIN_BID"}
  prof=$(profile_for "$suffix")
  [[ -n "$prof" && -f "$prof" ]] || { echo "ERROR: no profile for $bid" >&2; exit 1; }
  ent="$WORK/ent-$(basename "$appex").plist"
  entitlements_from_profile "$prof" "$ent"
  cp "$prof" "$appex/embedded.mobileprovision"
  codesign -f -s "$IDENTITY" --entitlements "$ent" --generate-entitlement-der "$appex"
  echo "signed extension: $(basename "$appex")"
done

# --- sign nested frameworks of the app (no entitlements) ---
for fw in "$APP"/Frameworks/*.framework; do
  [[ -e "$fw" ]] || continue
  codesign -f -s "$IDENTITY" "$fw"
done

# --- sign the main app with the main profile ---
MAIN_PROF="$PROFILES/Telegram.mobileprovision"
entitlements_from_profile "$MAIN_PROF" "$WORK/ent-main.plist"
cp "$MAIN_PROF" "$APP/embedded.mobileprovision"
codesign -f -s "$IDENTITY" --entitlements "$WORK/ent-main.plist" --generate-entitlement-der "$APP"
echo "signed app: $(basename "$APP")"

# --- verify ---
codesign -v "$APP" && echo "verify OK"

# --- repack ---
# Zip from $WORK so the archive has the standard Payload/<App>.app layout;
# zipping inside Payload drops the top-level Payload/ and devicectl/idevice
# refuse the result ("did not contain an application bundle").
OUT="$WORK/Telegram-signed.ipa"
(cd "$WORK" && zip -qr "$OUT" Payload)
SIGNED_IPA="$PWD/Telegram-signed-$(date +%Y%m%d).ipa"
cp "$OUT" "$SIGNED_IPA"
echo "signed ipa: $SIGNED_IPA"

# --- install ---
if [[ -n "$UDID" ]]; then
  xcrun devicectl device install app --device "$UDID" "$APP"
  echo "installed on $UDID"
fi
