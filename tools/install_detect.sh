#!/bin/zsh
# 改正の検知を、この Mac で毎週月曜 7:00 に動かす（Mac が閉じていたら、次に開いたとき）
# デスクトップは macOS の保護があるので、必要なファイルだけ ~/Library/Application Support/yuri-detect に写して動かす
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)"
DST="$HOME/Library/Application Support/yuri-detect"
mkdir -p "$DST/tools"
cp "$SRC"/tools/{detect,jicpa,sb,check_updates}.py "$DST/tools/"
mkdir -p "$DST/data" && cp "$SRC/data/sources.json" "$DST/data/"
cp "$SRC/config.js" "$DST/"
cp "$SRC/.yuri-login" "$DST/" && chmod 600 "$DST/.yuri-login"
PL="$HOME/Library/LaunchAgents/jp.yuri.detect.plist"
cat > "$PL" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>jp.yuri.detect</string>
  <key>ProgramArguments</key><array><string>/usr/bin/python3</string><string>$DST/tools/detect.py</string></array>
  <key>StartCalendarInterval</key><dict><key>Weekday</key><integer>1</integer><key>Hour</key><integer>7</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>$DST/detect.log</string>
  <key>StandardErrorPath</key><string>$DST/detect.log</string>
</dict></plist>
PLIST
launchctl bootout "gui/$(id -u)" "$PL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PL"
echo "入れた：毎週月曜 7:00（ログ：$DST/detect.log）"
# やめるとき：launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/jp.yuri.detect.plist && rm ~/Library/LaunchAgents/jp.yuri.detect.plist
