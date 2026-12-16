# syntax=docker/dockerfile:1

# Builds Home HQ from source: the frontend with Node, the server with Cargo, then a small runtime image
# that holds the binary and the files it reads at run time (public/, resources/views/, storage/).

FROM node:24-slim AS assets
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY vite.config.ts tsconfig.json ./
COPY resources ./resources
COPY public ./public
RUN npm run build

FROM rust:1-trixie AS server
RUN apt-get update && apt-get install -y --no-install-recommends cmake clang && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY . .
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/app/target \
    cargo build --release --locked && cp target/release/home-hq /usr/local/bin/home-hq

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl tini \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --create-home --home-dir /app --uid 10001 homehq
WORKDIR /app
COPY --from=server /usr/local/bin/home-hq /usr/local/bin/home-hq
COPY --from=assets /app/public ./public
COPY resources/views ./resources/views
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN mkdir -p storage/app storage/logs && chown -R homehq:homehq storage

USER homehq
ENV APP_ENV=production \
    APP_DEBUG=false \
    APP_NAME="Home HQ" \
    APP_TIMEZONE=America/New_York \
    SERVER_HOST=0.0.0.0 \
    SERVER_PORT=8000 \
    DB_CONNECTION=sqlite \
    DATABASE_URL="sqlite:///app/storage/app/database.sqlite?mode=rwc&journal_mode=wal" \
    SESSION_DRIVER=database \
    SESSION_LIFETIME=10080 \
    CACHE_STORE=database \
    QUEUE_CONNECTION=sync \
    BROADCAST_CONNECTION=log \
    INERTIA_SSR=false \
    LOG_CHANNEL=stderr
VOLUME /app/storage
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
    CMD ["curl", "-fsS", "-o", "/dev/null", "http://127.0.0.1:8000/up"]
ENTRYPOINT ["tini", "--", "entrypoint.sh"]
CMD ["home-hq", "serve"]
