#!/usr/bin/env bash
# Start the unified MultiMind development server.
# This serves both the frontend and the /api routes on port 8000.

set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "[!] No .env file found. Copy .env.example to .env and add provider keys."
  echo
fi

echo "Starting MultiMind on http://localhost:8000 ..."
exec python dev_server.py
