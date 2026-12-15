#!/bin/sh
# SEO Tools launcher for Mac / Linux.
set -e
cd "$(dirname "$0")"
if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 was not found."
  echo "Install it from https://www.python.org/downloads/ (Mac)"
  echo "or with your package manager, e.g.:  sudo apt install python3"
  exit 1
fi
PORT="${PORT:-8000}"
HOST="${HOST:-127.0.0.1}"
export PORT HOST
echo "Starting SEO Tools at http://localhost:$PORT"
echo "Press Ctrl+C to stop."
# Open the browser if a desktop opener is available (ignore failures).
( sleep 1
  if command -v open >/dev/null 2>&1; then open "http://localhost:$PORT" || true
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "http://localhost:$PORT" || true
  fi ) >/dev/null 2>&1 &
exec python3 server.py
