#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
DEST="$HOME/Library/Application Support/BudimasPrintAgent"
PLIST="$HOME/Library/LaunchAgents/id.budimas.print-agent.plist"
mkdir -p "$DEST" "$HOME/Library/LaunchAgents"
chmod 700 "$DEST"
OLD_ORIGIN=$(/usr/bin/plutil -extract origin raw -o - "$DEST/settings.plist" 2>/dev/null || echo 'https://erp.budimas.swakarya.my.id:9092')
ORIGIN=$(/usr/bin/osascript - "$OLD_ORIGIN" <<'APPLESCRIPT'
on run argv
 return text returned of (display dialog "Alamat ERP (protokol, domain, port; tanpa path atau / di akhir):" default answer (item 1 of argv) with title "Budimas Print Agent")
end run
APPLESCRIPT
)
BROWSER='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
if [ ! -x "$BROWSER" ]; then BROWSER='/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'; fi
if [ ! -x "$BROWSER" ]; then
 echo 'Pasang Google Chrome atau Microsoft Edge di folder Applications, lalu ulangi installer.'
 read -r -p 'Tekan Enter untuk keluar.'
 exit 1
fi
TOKEN=$(/usr/bin/plutil -extract token raw -o - "$DEST/settings.plist" 2>/dev/null || /usr/bin/openssl rand -hex 32)
TEMP_CONFIG=$(mktemp "$DEST/settings.XXXXXX")
trap 'rm -f "$TEMP_CONFIG"' EXIT
/usr/bin/plutil -create xml1 "$TEMP_CONFIG"
/usr/bin/plutil -insert origin -string "$ORIGIN" "$TEMP_CONFIG"
/usr/bin/plutil -insert token -string "$TOKEN" "$TEMP_CONFIG"
/usr/bin/plutil -insert browser -string "$BROWSER" "$TEMP_CONFIG"
chmod 600 "$TEMP_CONFIG"
BUDIMAS_CONFIG="$TEMP_CONFIG" ./budimas-print-agent --check-config
launchctl bootout "gui/$(id -u)/id.budimas.print-agent" 2>/dev/null || true
if /usr/sbin/lsof -iTCP:18181 -sTCP:LISTEN -t >/dev/null 2>&1; then
 echo 'Port 18181 masih dipakai Agent lama/program lain. Tutup Agent lama, lalu ulangi. Tidak ada proses lain yang dihentikan otomatis.'
 read -r -p 'Tekan Enter untuk keluar.'
 exit 1
fi
cp budimas-print-agent "$DEST/budimas-print-agent"
cp Copy-Token.command "$DEST/Copy-Token.command"
cp README.md "$DEST/PETUNJUK.txt"
chmod 700 "$DEST/budimas-print-agent" "$DEST/Copy-Token.command"
mv "$TEMP_CONFIG" "$DEST/settings.plist"
/usr/bin/plutil -create xml1 "$PLIST"
/usr/bin/plutil -insert Label -string id.budimas.print-agent "$PLIST"
/usr/bin/plutil -insert ProgramArguments -json '[]' "$PLIST"
/usr/bin/plutil -insert ProgramArguments.0 -string "$DEST/budimas-print-agent" "$PLIST"
/usr/bin/plutil -insert RunAtLoad -bool true "$PLIST"
/usr/bin/plutil -insert KeepAlive -bool true "$PLIST"
/usr/bin/plutil -insert ThrottleInterval -integer 10 "$PLIST"
/usr/bin/plutil -insert StandardOutPath -string "$DEST/agent.log" "$PLIST"
/usr/bin/plutil -insert StandardErrorPath -string "$DEST/agent-error.log" "$PLIST"
chmod 600 "$PLIST"
launchctl bootstrap "gui/$(id -u)" "$PLIST"
printf '%s' "$TOKEN" | pbcopy
/usr/bin/osascript -e 'display dialog "Agent terpasang dan token sudah disalin. Buka Pengaturan Printer ERP, tempel token, centang Ingat koneksi, lalu pilih printer dan Simpan. Agent otomatis aktif setiap login Mac." buttons {"OK"} default button "OK" with title "Budimas Print Agent"'
