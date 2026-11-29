#!/usr/bin/env bash
# Instala entradas no crontab do usuário atual: start 7h, stop 23h (seg–sex).
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)"
START="$DIR/scripts/start-proxy.sh"
STOP="$DIR/scripts/stop-proxy.sh"

chmod +x "$START" "$STOP"

START_LINE="0 7 * * 1-5 $START"
STOP_LINE="0 23 * * 1-5 $STOP"

{
  crontab -l 2>/dev/null | grep -vF "$START" | grep -vF "$STOP" || true
  echo "$START_LINE"
  echo "$STOP_LINE"
} | crontab -

echo "Crontab instalado:"
crontab -l | grep cursor-proxy