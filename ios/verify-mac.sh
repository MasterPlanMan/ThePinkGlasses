#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if ! xcrun --find swiftc >/dev/null 2>&1; then
  echo "Open Xcode once and select it in Xcode > Settings > Locations > Command Line Tools."
  exit 1
fi
plutil -lint App/Info.plist Extension/Info.plist Shared/PinkGlasses.entitlements PinkGlasses.xcodeproj/project.pbxproj
xcodebuild -project PinkGlasses.xcodeproj -scheme PinkGlasses \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath DerivedData CODE_SIGNING_ALLOWED=NO build
echo "Unsigned simulator build succeeded. A signed physical iPhone test is still required."
