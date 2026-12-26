# syntax=docker/dockerfile:1
# The node image is pinned by digest (same in all three stages); Dependabot updates it weekly.

# ---- 1. build: install everything, compile shared + server + web ----
FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS build
WORKDIR /app
# Copy only package manifests first: Docker caches `npm ci` until they change.
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY . .
RUN npm run build

# ---- 2. prod-deps: only what the server needs at runtime ----
FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --omit=dev --workspace=server

# ---- 3. runtime: small image, no compilers, no dev tools, not root ----
FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e
ENV NODE_ENV=production PORT=3000 INTERNAL_PORT=9300 DB_PATH=/app/data/party.db
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/shared/package.json ./shared/
COPY --from=build /app/shared/dist ./shared/dist
COPY --from=build /app/server/package.json ./server/
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/web/dist ./web/dist
COPY --from=build /app/content ./content
COPY --from=build /app/LICENSE ./
# The only writable place: the database folder, mounted as a volume (compose.yaml).
# Created here and owned by "node", so a fresh volume starts with the right owner.
RUN mkdir -p /app/data && chown node:node /app/data
# The "node" user exists in the official image; files stay owned by root (read-only for the app).
USER node
# 3000: the site (through Cloudflare). 9300: internal status, never published.
EXPOSE 3000 9300
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://localhost:3000/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server/dist/index.js"]
