#!/usr/bin/env bash
# Brings games-service (public) into .games-service/ so tests run against the real Table Host, runtime and SDK.
#   scripts/games-service.sh                        clone or update .games-service to games-service.ref
#   GAMES_SERVICE_REF=main scripts/games-service.sh use a specific branch, tag or commit
#   GAMES_SERVICE_DIR=../games-service scripts/games-service.sh   symlink a local checkout instead
set -euo pipefail
cd "$(dirname "$0")/.."
DIR=.games-service
REF=${GAMES_SERVICE_REF:-$(sed 's/#.*//' games-service.ref | tr -d '[:space:]')}
[[ "$REF" =~ ^[A-Za-z0-9._/-]+$ ]] || { echo "games-service.ref: '$REF' is not a branch, tag or commit" >&2; exit 1; }

if [ -n "${GAMES_SERVICE_DIR:-}" ]; then
  [ -f "$GAMES_SERVICE_DIR/packages/sdk/src/index.ts" ] || { echo "$GAMES_SERVICE_DIR is not a games-service checkout" >&2; exit 1; }
  rm -rf "$DIR"
  ln -s "$(cd "$GAMES_SERVICE_DIR" && pwd)" "$DIR"
  echo "using local games-service at $GAMES_SERVICE_DIR ($(git -C "$DIR" rev-parse --short HEAD 2>/dev/null || echo '?'))"
else
  if [ -L "$DIR" ]; then rm "$DIR"; fi
  if [ ! -d "$DIR/.git" ]; then
    rm -rf "$DIR"
    git clone --quiet --filter=blob:none https://github.com/klaushofrichter/games-service "$DIR"
  fi
  git -C "$DIR" fetch --quiet origin "$REF"
  git -C "$DIR" checkout --quiet --detach FETCH_HEAD
  echo "games-service $REF at $(git -C "$DIR" rev-parse --short HEAD)"
fi
[ -d "$DIR/node_modules" ] && [ "${FORCE_NPM_CI:-0}" != 1 ] || (cd "$DIR" && npm ci --no-audit --no-fund --loglevel=error)
