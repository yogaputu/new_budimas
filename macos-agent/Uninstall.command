#!/bin/bash
set -euo pipefail
/usr/bin/osascript -e 'display dialog "Hapus Budimas Print Agent dan pengaturan lokal akun ini? Driver printer dan data ERP tetap." buttons {"Batal", "Hapus"} default button "Batal" cancel button "Batal"'
launchctl bootout "gui/$(id -u)/id.budimas.print-agent" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/id.budimas.print-agent.plist"
rm -rf "$HOME/Library/Application Support/BudimasPrintAgent"
echo 'Agent dihapus. Gunakan Hapus Token di ERP untuk menghapus koneksi browser.'
