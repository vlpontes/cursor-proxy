#!/usr/bin/env bash
# Inicia o cursor-proxy em background e grava o PID.
# Uso: ./scripts/start-proxy.sh (ou via cron)

set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"
PID_FILE="${PID_FILE:-/tmp/cursor-proxy.pid}"
LOG_FILE="${LOG_FILE:-/tmp/cursor-proxy.log}"
PORT="${PORT:-3080}"
NODE_BIN="${NODE_BIN:-$(command -v node 2>/dev/null || true)}"
if [ -z "$NODE_BIN" ]; then
  for candidate in /usr/bin/node /usr/local/bin/node; do
    if [ -x "$candidate" ]; then
      NODE_BIN="$candidate"
      break
    fi
  done
fi
TARGET_MARKER="server.js"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S %z')] $*"
}

find_proxy_pid_by_port() {
  local pids pid
  pids="$(ss -ltnp 2>/dev/null | awk -v port=":$PORT" '$4 ~ port {print $0}' | sed -n 's/.*pid=\([0-9]\+\).*/\1/p')"
  for pid in $pids; do
    if [ -r "/proc/$pid/cmdline" ] && tr '\0' ' ' < "/proc/$pid/cmdline" | grep -Fq "$TARGET_MARKER"; then
      echo "$pid"
      return 0
    fi
  done
  return 1
}

if [ -z "$NODE_BIN" ]; then
  log "Erro: node não encontrado no PATH."
  exit 1
fi

if [ -f "$PID_FILE" ]; then
  PID="$(cat "$PID_FILE")"
  if kill -0 "$PID" 2>/dev/null; then
    if [ -r "/proc/$PID/cmdline" ] && tr '\0' ' ' < "/proc/$PID/cmdline" | grep -Fq "$TARGET_MARKER"; then
      log "Proxy já está rodando (PID $PID)."
      exit 0
    fi
    log "PID $PID existe, mas não é o proxy esperado. Limpando PID antigo."
  fi
  rm -f "$PID_FILE"
fi

if EXISTING_PID="$(find_proxy_pid_by_port)"; then
  echo "$EXISTING_PID" > "$PID_FILE"
  log "Proxy já estava ativo na porta $PORT (PID $EXISTING_PID). PID file reconstruído em $PID_FILE."
  exit 0
fi

cd "$DIR"
# Opcional: restrinja a Máquina B — ALLOWED_CLIENT_IPS="192.168.1.20" (ver README e server.js)
nohup env PORT="$PORT" "$NODE_BIN" server.js >> "$LOG_FILE" 2>&1 &
echo $! > "$PID_FILE"
log "Proxy iniciado na porta $PORT (PID $(cat "$PID_FILE")). Log: $LOG_FILE"