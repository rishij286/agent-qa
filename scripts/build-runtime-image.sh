#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
IMAGE="${AGENTQA_DOCKER_IMAGE:-agentqa-runtime:v0}"
# Build context is the fixture so Linux npm ci produces correct optional deps.
docker build \
  -t "$IMAGE" \
  -f "$ROOT/packages/sandbox-docker/Dockerfile" \
  "$ROOT/packages/fixtures/order-api"
DIGEST="$(docker images --no-trunc --quiet "$IMAGE" | head -1)"
echo "Built $IMAGE"
echo "Digest: $DIGEST"
