#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="$ROOT/packages/fixtures/order-api"
BUNDLE="$ROOT/packages/fixtures/order-api.bundle"

cd "$REPO"
if [[ ! -d node_modules ]]; then
  npm install
fi

if [[ ! -d .git ]]; then
  if [[ -f "$BUNDLE" ]]; then
    git clone "$BUNDLE" "$REPO/.fixture-git-tmp"
    mv "$REPO/.fixture-git-tmp/.git" "$REPO/.git"
    rm -rf "$REPO/.fixture-git-tmp"
    git checkout -f master 2>/dev/null || git checkout -f main
  else
    git init
    git add -A
    git -c user.email=agentqa@local -c user.name=AgentQA commit -m "baseline order-api"
  fi
fi

echo "Fixture ready: $(git rev-parse HEAD)"
