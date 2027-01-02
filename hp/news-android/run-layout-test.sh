#!/bin/bash
# Robolectric JVM layout test for the news list screen.
# Canonical route is Gradle (:app:testDebugUnitTest, deps declared in
# app/build.gradle), but the Gradle daemon gets OOM-killed on the VM,
# so this script runs the same test manually: aapt2 resource APK +
# javac + JUnitCore with Robolectric in offline mode. Dependencies
# are cached under $NEWS_ROBO_CACHE (default ~/workspace/.cache/
# news-robolectric) and downloaded from Maven Central / Google Maven
# on first run. Run before publish-update.sh.
set -euo pipefail
cd "$(dirname "$0")"

SDK="${ANDROID_SDK:-$HOME/workspace/tools/android-sdk}"
BT="$SDK/build-tools/35.0.0"
ANDROID_JAR="$SDK/platforms/android-35/android.jar"
export JAVA_HOME="${JAVA_HOME:-$HOME/workspace/tools/jdk-17.0.21.1+2}"
export PATH="$JAVA_HOME/bin:$BT:$PATH"
CACHE="${NEWS_ROBO_CACHE:-$HOME/workspace/.cache/news-robolectric}"
ANDROID_ALL="android-all-instrumented-15-robolectric-12650502-i7.jar"
mkdir -p "$CACHE/deps" "$CACHE/android-all" "$CACHE/tmp" "$CACHE/work"

if [ ! -f "$CACHE/deps/robolectric-4.14.1.jar" ]; then
  echo "downloading Robolectric dependencies into $CACHE/deps ..."
  CACHE="$CACHE" python3 - <<'PY'
import os, pathlib, re, subprocess
import xml.etree.ElementTree as ET
NS = {'m': 'http://maven.apache.org/POM/4.0.0'}
cache = pathlib.Path(os.environ['CACHE'])
out = cache / 'deps'; out.mkdir(parents=True, exist_ok=True)
seen = {}
def fetch(url, dest):
    subprocess.run(['curl', '-sfL', '-o', str(dest), url], check=True)
def pom(g, a, v):
    path = f"{g.replace('.','/')}/{a}/{v}/{a}-{v}.pom"
    dest = cache / 'poms' / path
    dest.parent.mkdir(parents=True, exist_ok=True)
    if not dest.exists():
        fetch('https://repo.maven.apache.org/maven2/' + path, dest)
    return ET.parse(dest).getroot()
def text(el, tag):
    e = el.find(f'm:{tag}', NS)
    return e.text.strip() if e is not None and e.text else None
def resolve(g, a, v):
    if (g, a) in seen: return
    seen[(g, a)] = v
    try: root = pom(g, a, v)
    except Exception: return
    props = {'project.version': v, 'pom.version': v}
    for src in [root]:
        pe = src.find('m:properties', NS)
        if pe is not None:
            for c in pe: props[c.tag.split('}')[1]] = c.text or ''
    dm = {}
    parent = root.find('m:parent', NS)
    if parent is not None:
        try:
            proot = pom(text(parent,'groupId'), text(parent,'artifactId'),
                        text(parent,'version'))
            pe = proot.find('m:properties', NS)
            if pe is not None:
                for c in pe: props.setdefault(c.tag.split('}')[1], c.text or '')
            dme = proot.find('m:dependencyManagement/m:dependencies', NS)
            if dme is not None:
                for d in dme:
                    dm[(text(d,'groupId'), text(d,'artifactId'))] = text(d,'version')
        except Exception: pass
    def sub(x):
        return None if x is None else re.sub(
            r'\$\{([^}]+)\}', lambda m: props.get(m.group(1), m.group(0)), x)
    dme = root.find('m:dependencyManagement/m:dependencies', NS)
    if dme is not None:
        for d in dme:
            dm[(text(d,'groupId'), text(d,'artifactId'))] = sub(text(d,'version'))
    deps = root.find('m:dependencies', NS)
    if deps is not None:
        for d in deps:
            if (text(d,'scope') or 'compile') in ('test','provided','system'):
                continue
            if text(d,'optional') == 'true': continue
            dg, da = sub(text(d,'groupId')), sub(text(d,'artifactId'))
            dv = sub(text(d,'version')) or dm.get((dg, da))
            if not dv or '${' in dv: continue
            resolve(dg, da, dv.strip('[]()').split(',')[-1])
    if (text(root,'packaging') or 'jar') != 'pom':
        jar = out / f"{a}-{v}.jar"
        if not jar.exists():
            try:
                fetch(f"https://repo.maven.apache.org/maven2/"
                      f"{g.replace('.','/')}/{a}/{v}/{a}-{v}.jar", jar)
            except Exception: pass
resolve('org.robolectric', 'robolectric', '4.14.1')
resolve('junit', 'junit', '4.13.2')
# AndroidX test artifacts live on Google Maven as AARs.
import zipfile
for name, url in [
    ('monitor-1.7.2',
     'https://dl.google.com/dl/android/maven2/androidx/test/monitor/1.7.2/monitor-1.7.2.aar'),
    ('espresso-idling-resource-3.6.1',
     'https://dl.google.com/dl/android/maven2/androidx/test/espresso/espresso-idling-resource/3.6.1/espresso-idling-resource-3.6.1.aar'),
]:
    jar = out / (name + '.jar')
    if not jar.exists():
        aar = out / (name + '.aar')
        fetch(url, aar)
        jar.write_bytes(zipfile.ZipFile(aar).read('classes.jar'))
print('dependencies ready:', len(list(out.glob("*.jar"))), 'jars')
PY
fi
if [ ! -f "$CACHE/android-all/$ANDROID_ALL" ]; then
  echo "downloading $ANDROID_ALL ..."
  curl -sfL -o "$CACHE/android-all/$ANDROID_ALL" \
    "https://repo.maven.apache.org/maven2/org/robolectric/android-all-instrumented/15-robolectric-12650502-i7/$ANDROID_ALL"
fi

WORK="$CACHE/work"
rm -rf "$WORK/classes" "$WORK/gen"
mkdir -p "$WORK/classes" "$WORK/gen"
"$BT/aapt2" compile --dir app/src/main/res -o "$WORK/res.zip"
"$BT/aapt2" link -o "$WORK/resource.apk" -I "$ANDROID_JAR" \
  --manifest app/src/main/AndroidManifest.xml \
  --java "$WORK/gen" \
  --min-sdk-version 34 --target-sdk-version 35 \
  "$WORK/res.zip"
find app/src/main/java app/src/test/java "$WORK/gen" -name '*.java' \
  > "$WORK/sources.txt"
javac -encoding UTF-8 -source 17 -target 17 \
  -cp "$ANDROID_JAR:$CACHE/deps/*" -d "$WORK/classes" @"$WORK/sources.txt"
mkdir -p "$WORK/classes/com/android/tools"
cat > "$WORK/classes/com/android/tools/test_config.properties" <<EOF
android_merged_manifest=$(pwd)/app/src/main/AndroidManifest.xml
android_resource_apk=$WORK/resource.apk
android_custom_package=com.tarematsu.news
EOF
java -Xmx1024m -Djava.io.tmpdir="$CACHE/tmp" \
  -Drobolectric.offline=true \
  -Drobolectric.dependency.dir="$CACHE/android-all" \
  -cp "$WORK/classes:$ANDROID_JAR:$CACHE/deps/*" \
  org.junit.runner.JUnitCore \
  com.tarematsu.news.MainActivityLayoutTest \
  com.tarematsu.news.FelisPathsTest \
  com.tarematsu.news.NewsWidgetTest \
  com.tarematsu.news.ClockWidgetTest \
  com.tarematsu.news.ChibiTtsTest \
  com.tarematsu.news.MuseNotificationListenerTest
