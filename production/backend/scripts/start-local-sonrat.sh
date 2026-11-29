#!/usr/bin/env bash
set -Eeuo pipefail

# Starts the separated local stack used by Sonrat voice testing.
# Targeted port cleanup only; no broad process or data deletion.
BACKEND_DIR="${SONRAT_BACKEND_DIR:-$(cd "$(dirname "$0")/.." && pwd)}"
CLIENT_DIR="${SONRAT_CLIENT_DIR:-$HOME/sonrat-client}"
FRONTEND_PORT="${FRONTEND_PORT:-3000}"
API_PORT="${API_PORT:-4000}"
VOICE_PORT="${VOICE_PORT:-4100}"
NGROK_PORT="${NGROK_PORT:-4040}"
LOG_DIR="${SONRAT_LOCAL_LOG_DIR:-$BACKEND_DIR/.local-logs}"
START_TUNNEL="${START_SONRAT_TUNNEL:-1}"

mkdir -p "$LOG_DIR"

if [[ ! -d "$CLIENT_DIR" ]]; then
  echo "Frontend directory not found: $CLIENT_DIR" >&2
  exit 1
fi

if [[ ! -f "$BACKEND_DIR/.env.local" && ! -f "$BACKEND_DIR/.env" ]]; then
  echo "Missing $BACKEND_DIR/.env.local or .env" >&2
  exit 1
fi

# The workspace packages run under separate Turbo processes. Explicitly load
# the selected local environment into their inherited process environment so
# Prisma, the worker, and the API all use the same database/Redis settings.
load_local_env() {
  local env_file="$BACKEND_DIR/.env.local"
  [[ -f "$env_file" ]] || env_file="$BACKEND_DIR/.env"
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ -z "$line" || "$line" == \#* ]] && continue
    local key="${line%%=*}" value="${line#*=}"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    value="${value#\"}"
    value="${value%\"}"
    export "$key=$value"
  done < "$env_file"
}

load_local_env

kill_port() {
  local port="$1"
  local pids
  pids="$(lsof -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null || true)"
  if [[ -n "$pids" ]]; then
    echo "Stopping stale listener on port $port"
    kill $pids 2>/dev/null || true
    for _ in {1..20}; do
      sleep 0.25
      [[ -z "$(lsof -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null || true)" ]] && break
    done
  fi
}

# `pnpm dev` launches a Turborepo process tree. Killing only the shell that
# launched it leaves old workers alive because workers do not listen on a
# port. Remove only processes whose command line belongs to this repository.
kill_stale_sonrat_processes() {
  local pid
  kill_tree() {
    local parent="$1" child
    while read -r child; do
      [[ -z "$child" ]] && continue
      kill_tree "$child"
    done < <(pgrep -P "$parent" 2>/dev/null || true)
    kill -TERM "$parent" 2>/dev/null || true
  }
  # Kill the Turborepo parent first. Killing only a port listener lets the
  # old watcher recreate it while this script is starting a second stack.
  while read -r pid; do
    [[ -z "$pid" ]] && continue
    [[ "$pid" == "$$" ]] && continue
    kill_tree "$pid"
  done < <(
    ps -axo pid=,command= | awk -v root="$BACKEND_DIR" \
      '$0 ~ root && ($0 ~ /turbo.*run dev/ || $0 ~ /tsx.*watch/ || $0 ~ /typescript.*--watch/) {print $1}'
  )
  sleep 1
}

wait_for_http() {
  local url="$1"
  for _ in {1..60}; do
    if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then return 0; fi
    sleep 0.5
  done
  echo "Health check failed: $url" >&2
  return 1
}

kill_stale_sonrat_processes
kill_port "$FRONTEND_PORT"
kill_port "$API_PORT"
kill_port "$VOICE_PORT"
if [[ "$START_TUNNEL" == "1" ]]; then kill_port "$NGROK_PORT"; fi

PIDS=()
cleanup() {
  trap - EXIT INT TERM
  for pid in "${PIDS[@]:-}"; do kill "$pid" 2>/dev/null || true; done
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "Starting backend API, worker, and voice runtime..."
(cd "$BACKEND_DIR" && pnpm dev >"$LOG_DIR/backend.log" 2>&1) & PIDS+=("$!")

echo "Starting frontend..."
(cd "$CLIENT_DIR" && pnpm dev --port "$FRONTEND_PORT" >"$LOG_DIR/frontend.log" 2>&1) & PIDS+=("$!")

if [[ "$START_TUNNEL" == "1" ]]; then
  if ! command -v ngrok >/dev/null 2>&1; then
    echo "ngrok is not installed; continuing without a public media tunnel" >&2
  else
    echo "Starting VoiceLink media tunnel..."
    (cd "$BACKEND_DIR" && pnpm tunnel >"$LOG_DIR/ngrok.log" 2>&1) & PIDS+=("$!")
  fi
fi

wait_for_http "http://127.0.0.1:$API_PORT/health"
wait_for_http "http://127.0.0.1:$VOICE_PORT/health"
wait_for_http "http://127.0.0.1:$FRONTEND_PORT/login"

echo
echo "Sonrat local stack is healthy."
echo "Dashboard: http://localhost:$FRONTEND_PORT/login"
echo "API:       http://localhost:$API_PORT/health"
echo "Voice:     http://localhost:$VOICE_PORT/health"
echo "Logs:      $LOG_DIR"
echo "Press Ctrl-C to stop only this stack."

wait
