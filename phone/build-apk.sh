#!/bin/bash
# Makes the offline test APK. Needs Google's Android build tools and a signing key (never put the key in GitHub):
#   BT=<build-tools folder> JAR=<android.jar> KEY=<key file> KEYPASS=<password> phone/build-apk.sh out.apk
set -euo pipefail
cd "$(dirname "$0")/.."; out=$(realpath -m "$1"); W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
npx vite build apps/main -c phone/vite.config.js --logLevel warn; npx vite build apps/team -c phone/vite.config.js --logLevel warn
mkdir -p "$W/assets" "$W/classes" "$W/dex"; cp -r dist/phone "$W/assets/site"
"$BT/aapt2" compile --dir phone/android/res -o "$W/res.zip"
"$BT/aapt2" link -o "$W/a.apk" -I "$JAR" --manifest phone/android/AndroidManifest.xml -A "$W/assets" -0 wasm "$W/res.zip"
javac -nowarn --release 11 -cp "$JAR" -d "$W/classes" phone/android/src/*.java
"$BT/d8" --release --min-api 26 --lib "$JAR" --output "$W/dex" $(find "$W/classes" -name '*.class')
(cd "$W/dex" && jar uf "$W/a.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$W/a.apk" "$W/b.apk"
"$BT/apksigner" sign --v4-signing-enabled false --ks "$KEY" --ks-pass env:KEYPASS --out "$out" "$W/b.apk"
"$BT/apksigner" verify --min-sdk-version 26 "$out" && ls -lh "$out"
