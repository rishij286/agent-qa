# Runtime image with Linux-native node_modules for the order-api fixture.
FROM node:24-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /workspace

# Fixture manifests are copied at build time; sources are overlaid per attempt.
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts=false

CMD ["sleep", "infinity"]
