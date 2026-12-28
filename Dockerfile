# The OpenSkyWar server, serving the website and the game client too (STATIC_DIR) and the API under /api.
# docker compose in deploy/docker runs it with PostgreSQL and Caddy; docs/HOSTING.md has the rest.
#
#   docker build -t openskywar .

ARG NODE_VERSION=24

# Every workspace's dependencies, and the build
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /src
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json package-lock.json ./
COPY common/package.json common/
COPY engine/package.json engine/
COPY server/package.json server/
COPY client/package.json client/
COPY web/package.json web/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json tsconfig.json ./
COPY common common
COPY engine engine
COPY server server
COPY client client
COPY web web
RUN npm run build

# The server's production dependencies only
FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY common/package.json common/
COPY engine/package.json engine/
COPY server/package.json server/
COPY client/package.json client/
COPY web/package.json web/
RUN npm ci --omit=dev --no-audit --no-fund --workspace=server --workspace=engine --workspace=common

FROM node:${NODE_VERSION}-alpine
WORKDIR /app
# The workspaces' package.json and node_modules (npm nests a package in server/node_modules when two versions of it
# are needed), then what the build made
COPY --from=deps /app ./
RUN rm -rf client web
COPY --from=build /src/common/dist common/dist
COPY --from=build /src/engine/dist engine/dist
COPY --from=build /src/server/dist server/dist
COPY LICENSE LICENSE-ASSETS.md ./
COPY --from=build /src/web/dist static/web
COPY --from=build /src/client/dist static/client
# The commands next to the server: docker compose exec server skywar-admin list
RUN printf '#!/bin/sh\nexec node /app/server/dist/bin/admin.js "$@"\n' > /usr/local/bin/skywar-admin \
    && printf '#!/bin/sh\nexec node /app/server/dist/bin/migrate.js "$@"\n' > /usr/local/bin/skywar-migrate \
    && chmod +x /usr/local/bin/skywar-admin /usr/local/bin/skywar-migrate
ENV NODE_ENV=production \
    PORT=3000 \
    STATIC_DIR=/app/static \
    TRUST_PROXY=1 \
    LOG_FILE=0
LABEL org.opencontainers.image.title="OpenSkyWar" \
    org.opencontainers.image.licenses="AGPL-3.0-or-later" \
    org.opencontainers.image.source="https://github.com/Zetsyog/skywar"
USER node
WORKDIR /app/server
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
    CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
# node itself gets SIGTERM, so the games are saved on the way down
CMD ["node", "dist/index.js"]
