#!/bin/bash
# Build the news APK (manual aapt2/javac/d8 pipeline; Gradle OOMs on the VM)
# and publish it for in-app self-update from R2 (paired devices only,
# served by homepanel-cloud /v1/kurashi-update/*; nothing in the public
# repo since 2026-12-25):
#   R2 kurashi/News-<versionCode>.apk
#   R2 kurashi/update-manifest.json (uploaded after the APK)
# Usage: publish-update.sh [extra-output-apk]
# Release flow: bump versionCode/versionName in app/build.gradle, run
# this, then push main. Installed paired apps check the manifest on
# launch, download the APK, verify sha256 + signer, and prompt the
# system installer. Upload uses the Cloudflare API token in
# ~/.cloudflare-token (never printed, never committed).
set -euo pipefail
cd "$(dirname "$0")"

SDK="${ANDROID_SDK:-$HOME/workspace/tools/android-sdk}"
BT="$SDK/build-tools/35.0.0"
ANDROID_JAR="$SDK/platforms/android-35/android.jar"
export JAVA_HOME="${JAVA_HOME:-$HOME/workspace/tools/jdk-17.0.21.1+2}"
export PATH="$JAVA_HOME/bin:$BT:$PATH"
KEYSTORE="${DEBUG_KEYSTORE:-$HOME/.android/debug.keystore}"

VERSION_CODE=$(grep -oP 'versionCode\s+\K[0-9]+' app/build.gradle)
VERSION_NAME=$(grep -oP "versionName\s+'\K[^']+" app/build.gradle)

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

"$BT/aapt2" compile --dir app/src/main/res -o "$WORK/res.zip"
# -A assets: keep assets dir in manual pipeline;
# without it the manual pipeline silently drops assets.
# Assets were removed in 1.8.341; an empty dir keeps aapt2 happy
# in fresh worktrees where the untracked empty dir does not exist.
mkdir -p app/src/main/assets
"$BT/aapt2" link -o "$WORK/base.apk" -I "$ANDROID_JAR" \
  -A app/src/main/assets \
  --manifest app/src/main/AndroidManifest.xml \
  --java "$WORK/gen" \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  --min-sdk-version 34 --target-sdk-version 35 \
  "$WORK/res.zip"

# No secret is embedded in the APK: cloud reads authenticate
# per paired device (see Pairing.java).

mkdir -p "$WORK/classes"
find app/src/main/java "$WORK/gen" -name '*.java' > "$WORK/sources.txt"
javac -encoding UTF-8 -source 17 -target 17 -cp "$ANDROID_JAR" -d "$WORK/classes" \
  @"$WORK/sources.txt"

# Guard: no unguarded call to an API newer than minSdk
# (2026-12-25 NoSuchMethodError when minSdk was 28:
# Matcher StringBuilder overloads are API 34+; JVM
# tests cannot see it). minSdk is 34 since 2026-12-28
# (AQUOS R7 / Android 14 only), so the gate now guards
# against API 35+ calls. check-api-level.py checks
# every bytecode
# reference against the SDK api-versions database.
python3 check-api-level.py "$WORK/classes" --min-sdk 34 \
  --api-versions "$SDK/platforms/android-35/data/api-versions.xml" \
  --javap "$JAVA_HOME/bin/javap"

mkdir -p "$WORK/dex" dist
# Emit the R8 mapping so obfuscated crash traces from
# the device can be retraced (2026-12-25: a
# NoSuchMethodError trace needed a full rebuild to
# identify GmailImap.replaceAllWith). Kept locally in
# dist/, never uploaded.
printf -- '-printmapping %s\n' \
  "$(pwd)/dist/mapping-$VERSION_NAME.txt" \
  > "$WORK/mapping.pro"
# R8 (bundled in d8.jar) instead of plain d8: tree-shaking
# + optimization, no obfuscation (see app/proguard-rules.pro).
# ~50KB off the APK, which is also the self-update download.
java -cp "$BT/lib/d8.jar" com.android.tools.r8.R8 \
  --release --lib "$ANDROID_JAR" --min-api 34 \
  --pg-conf app/proguard-rules.pro \
  --pg-conf "$WORK/mapping.pro" \
  --output "$WORK/dex" \
  $(find "$WORK/classes" -name '*.class')

# Guard: the XXX JS bridge is only exposed to the page
# when @JavascriptInterface survives R8 as a runtime
# annotation. Method names alone in the dex proved
# nothing in 1.8.130-1.8.148 (manga / novel /
# orientation lock were dead while names were kept),
# so fail the publish if the annotation type or any
# bridge method name is missing from the dex.
for needle in 'Landroid/webkit/JavascriptInterface;' \
    'openMangaPage' 'openNovel' 'lockOrientation' \
    'isLandscape'; do
  if ! grep -aqF "$needle" "$WORK/dex/classes.dex"; then
    echo "publish aborted: $needle missing from dex" \
      "(XXX JS bridge would be dead)" >&2
    exit 1
  fi
done

# Guard: every AndroidManifest component (activity /
# service / receiver / provider) is instantiated by the
# framework by name, so its class name must survive R8
# in the dex. FelisReplyActivity and
# FelisNotificationActivity shipped without keep rules
# through 1.8.236: renamed in dex, named in manifest,
# notification reply/tap silently dead on device
# (2026-12-25). Fail the publish instead.
for component in $(grep -oP 'android:name="\.\K[A-Za-z0-9_]+' \
    app/src/main/AndroidManifest.xml | sort -u); do
  if ! grep -aqF "$component" "$WORK/dex/classes.dex"; then
    echo "publish aborted: manifest component $component" \
      "missing from dex (add an R8 -keep rule)" >&2
    exit 1
  fi
done
echo "dex guard: all manifest components present"

# jniLibs must be packed by hand too: the manual pipeline
# has no Gradle packaging step, and dropping it shipped an
# APK with no libirodori.so at all (irodori-cpu-apk-v1,
# 2026-12-31 silent Irodori). Native libs go in STORED so
# zipalign can page-align them and the installer extracts
# the engine to nativeLibraryDir (extractNativeLibs=true)
# where the app execs it as the irodori-cpu worker.
python3 - "$WORK/base.apk" "$WORK/dex/classes.dex" "$WORK/unsigned.apk" \
    app/src/main/jniLibs <<'PY'
import os, shutil, sys, zipfile
shutil.copy(sys.argv[1], sys.argv[3])
libs = []
for root, _dirs, files in os.walk(sys.argv[4]):
    for name in sorted(files):
        if name.endswith(".so"):
            full = os.path.join(root, name)
            arc = "lib/" + os.path.relpath(full, sys.argv[4])
            libs.append((full, arc))
if "lib/arm64-v8a/libirodori.so" not in [a for _f, a in libs]:
    sys.exit("publish aborted: lib/arm64-v8a/libirodori.so "
             "missing from jniLibs (Irodori would be silent)")
with zipfile.ZipFile(sys.argv[3], "a") as z:
    z.write(sys.argv[2], "classes.dex",
            compress_type=zipfile.ZIP_DEFLATED)
    for full, arc in libs:
        z.write(full, arc, compress_type=zipfile.ZIP_STORED)
print("packed native libs:", ", ".join(a for _f, a in libs))
PY

"$BT/zipalign" -f -P 16 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"
mkdir -p dist
# Sign with v1+v2+v3 for maximum installer compatibility:
# the v3-only build failed to install on AQUOS R7 (A202SH)
# with a bare "インストールできませんでした" (2026-12-25),
# including fresh installs after uninstall. v4 stays off
# (no .idsig sidecar is distributed).
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass pass:android \
  --ks-key-alias androiddebugkey --key-pass pass:android \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --v4-signing-enabled false \
  --out dist/News.apk "$WORK/aligned.apk"
"$BT/apksigner" verify dist/News.apk
# Gate the signed APK itself, not the source tree: the
# engine and the bundled reference voice must be inside,
# the engine STORED (page-aligned by zipalign above).
python3 - dist/News.apk <<'PY'
import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
names = {i.filename: i for i in z.infolist()}
engine = names.get("lib/arm64-v8a/libirodori.so")
if engine is None or engine.file_size < 100_000:
    sys.exit("publish aborted: libirodori.so missing/small in APK")
if engine.compress_type != zipfile.ZIP_STORED:
    sys.exit("publish aborted: libirodori.so not STORED in APK")
if "assets/irodori/felis-ref.wav" not in names:
    sys.exit("publish aborted: felis-ref.wav missing in APK")
print("apk gate: libirodori.so stored",
      engine.file_size, "bytes; felis-ref.wav present")
PY

SHA256=$(sha256sum dist/News.apk | cut -d' ' -f1)
cat > "$WORK/update-manifest.json" <<JSON
{
  "versionCode": $VERSION_CODE,
  "versionName": "$VERSION_NAME",
  "apkUrl": "https://homepanel-cloud.tarematsu.workers.dev/v1/kurashi-update/apk/News-$VERSION_CODE.apk",
  "sha256": "$SHA256"
}
JSON

# Upload APK first, manifest second, so a client can never
# see a manifest whose APK is not in R2 yet.
CF_TOKEN=$(cat "$HOME/.cloudflare-token")
CF_ACCOUNT=$(cat "$HOME/.cloudflare-account-id")
r2_put() { # key file content-type
  curl -sf -X PUT \
    -H "Authorization: Bearer $CF_TOKEN" \
    -H "Content-Type: $3" \
    --data-binary "@$2" \
    "https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT/r2/buckets/homepanel-updates/objects/$1" \
    > /dev/null
}
r2_put "kurashi/News-$VERSION_CODE.apk" dist/News.apk \
  application/vnd.android.package-archive
r2_put "kurashi/update-manifest.json" \
  "$WORK/update-manifest.json" application/json

# lan-home-v1: sync the same APK + manifest to the
# tablet bridge for LAN distribution at home (manifest
# last, like R2). Best-effort: without the tablet the
# cloud route above still works, so warn and continue.
TABLET_SH="$HOME/workspace/ssh/tablet.sh"
if [ -x "$TABLET_SH" ]; then
  UPD_DIR=/home/felis-gadget/.local/state/musegadget/updates
  if "$TABLET_SH" "mkdir -p /tmp/felis-upd && cat > /tmp/felis-upd/News-$VERSION_CODE.apk" < dist/News.apk \
     && "$TABLET_SH" "cat > /tmp/felis-upd/update-manifest.json" < "$WORK/update-manifest.json" \
     && "$TABLET_SH" "sudo install -d -o felis-gadget -g felis-gadget $UPD_DIR && sudo install -o felis-gadget -g felis-gadget -m 644 /tmp/felis-upd/News-$VERSION_CODE.apk $UPD_DIR/News-$VERSION_CODE.apk && sudo install -o felis-gadget -g felis-gadget -m 644 /tmp/felis-upd/update-manifest.json $UPD_DIR/update-manifest.json && rm -rf /tmp/felis-upd"; then
    echo "tablet LAN update synced $VERSION_NAME"
  else
    echo "WARN: tablet LAN update sync failed (cloud route unaffected)" >&2
  fi
fi

if [ "${1:-}" != "" ]; then cp dist/News.apk "$1"; fi
echo "mapping: dist/mapping-$VERSION_NAME.txt"
echo "published News $VERSION_NAME (versionCode $VERSION_CODE) to R2 sha256=$SHA256"
