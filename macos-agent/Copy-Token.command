#!/bin/bash
set -euo pipefail
/usr/bin/plutil -extract token raw -o - "$HOME/Library/Application Support/BudimasPrintAgent/settings.plist" | tr -d '\n' | pbcopy
/usr/bin/osascript -e 'display dialog "Token Agent sudah disalin. Tempel di Pengaturan Printer ERP." buttons {"OK"} default button "OK"'
