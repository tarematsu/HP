#!/bin/bash
# Rebuild the R8 mapping for the current code so an
# obfuscated crash trace from the device (settings
# "直近の異常終了") can be retraced to real class/method
# names. publish-update.sh does not emit a mapping, so
# this reruns the same aapt2/javac/R8 pipeline with
# -printmapping added; obfuscation is deterministic for
# the same inputs, and the script verifies the rebuilt
# dex matches dist/News.apk when that file exists.
# Usage: r8-mapping.sh [output-mapping-file]
# Default output: dist/mapping-<versionName>.txt
set -euo pipefail
cd "$(dirname "$0")"

SDK="${ANDROID_SDK:-$HOME/workspace/tools/android-sdk}"
BT="$SDK/build-tools/35.0.0"
ANDROID_JAR="$SDK/platforms/android-35/android.jar"
export JAVA_HOME="${JAVA_HOME:-$HOME/workspace/tools/jdk-17.0.21.1+2}"
export PATH="$JAVA_HOME/bin:$BT:$PATH"

VERSION_NAME=$(grep -oP "versionName\s+'\K[^']+" app/build.gradle)
OUT="${1:-dist/mapping-$VERSION_NAME.txt}"
mkdir -p dist "$(dirname "$OUT")"
OUT="$(cd "$(dirname "$OUT")" && pwd)/$(basename "$OUT")"

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

"$BT/aapt2" compile --dir app/src/main/res -o "$WORK/res.zip"
"$BT/aapt2" link -o "$WORK/base.apk" -I "$ANDROID_JAR" \
  --manifest app/src/main/AndroidManifest.xml \
  --java "$WORK/gen" \
  --min-sdk-version 28 --target-sdk-version 35 \
  "$WORK/res.zip"

mkdir -p "$WORK/classes"
find app/src/main/java "$WORK/gen" -name '*.java' \
  > "$WORK/sources.txt"
javac -encoding UTF-8 -source 17 -target 17 \
  -cp "$ANDROID_JAR" -d "$WORK/classes" \
  @"$WORK/sources.txt"

printf -- '-printmapping %s\n' "$OUT" > "$WORK/mapping.pro"
mkdir -p "$WORK/dex"
java -cp "$BT/lib/d8.jar" com.android.tools.r8.R8 \
  --release --lib "$ANDROID_JAR" --min-api 28 \
  --pg-conf app/proguard-rules.pro \
  --pg-conf "$WORK/mapping.pro" \
  --output "$WORK/dex" \
  $(find "$WORK/classes" -name '*.class')

echo "mapping: $OUT ($(wc -l < "$OUT") lines)"
if [ -f dist/News.apk ]; then
  python3 - "$WORK/dex/classes.dex" dist/News.apk <<'PY'
import hashlib, sys, zipfile
built = open(sys.argv[1], 'rb').read()
published = zipfile.ZipFile(sys.argv[2]).read('classes.dex')
same = hashlib.sha256(built).hexdigest() == \
    hashlib.sha256(published).hexdigest()
print('dex match with dist/News.apk:', same)
PY
fi
