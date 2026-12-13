#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p build
swiftc -O -target arm64-apple-macosx13.0 main.swift -o build/agent-arm64
swiftc -O -target x86_64-apple-macosx13.0 main.swift -o build/agent-x86_64
lipo -create build/agent-arm64 build/agent-x86_64 -output build/budimas-print-agent
codesign --force --sign - build/budimas-print-agent
