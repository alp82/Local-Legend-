#!/usr/bin/env bash
# Run in mobile/ after the bundle checks. Keep build files outside the EAS upload.
set -euo pipefail
out="$RUNNER_TEMP/preview"
mkdir -p "$out"
if [[ $APK == seed ]]; then
  id=3a5b958b-b904-4037-8b95-dff2b262e803
  commit=6039e61d1aa59cc7530cedf0b32d45deb90fb4c1
elif [[ $APK == build ]]; then
  commit=$GITHUB_SHA
  id=$(npx eas build --platform android --profile preview --wait --freeze-credentials --non-interactive --json |
    jq -er 'if length == 1 then .[0].id else error("Expected one APK") end')
else
  exit 1
fi
npx eas build:view "$id" --json > "$out/build.json"
url=$(node --input-type=module - "$out/build.json" "$ANDROID" "$commit" <<'JS'
import { artifact } from '../.github/scripts/runtime-gate.mjs';
import { readFileSync } from 'node:fs';
const [file, runtime, commit] = process.argv.slice(2);
console.log(artifact(JSON.parse(readFileSync(file)), runtime, commit));
JS
)
curl --proto '=https' --proto-redir '=https' --retry 3 -fsSL "$url" -o "$out/Local-Legend.apk"
signer=$(find "$ANDROID_HOME/build-tools" -name apksigner | sort -V | tail -1)
"$signer" verify --print-certs "$out/Local-Legend.apk" > "$out/signature"
grep -F 'certificate SHA-256 digest: 413616e95b8948c386ac753d3caceb96d5443f5d054bff1a8e361d122c3d4dfa' "$out/signature"
echo "$ANDROID" > "$out/runtime.txt"
