# App image (contracts/http-serving.md §Image runtime contract). Build arguments are the only
# ones allowed (SEC-004): APP_VERSION, APP_BUILD and SSPC_CATALOG.
FROM node:26.15.1@sha256:92161bd46fb90ae229ff170d73c37f231bb152f52d2264b72b8ac5d00c760f21 AS build
ARG APP_VERSION=0.0.0+dev
ARG APP_BUILD=local
ARG SSPC_CATALOG=false
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build -- --define "APP_VERSION='${APP_VERSION}'" --define "APP_BUILD='${APP_BUILD}'" --define "SSPC_CATALOG=${SSPC_CATALOG}"

FROM caddy:2.11.9@sha256:ba5419d52b77fc3e52d78418342ed27f009d9d36dbae790d12a5dfbbde1b4ab7
# Patched Alpine packages with the fixed versions of the CI scan (brotli, busybox, curl, openssl): the base image is pinned,
# so these packages are upgraded explicitly. Remove this line when the pinned Caddy image carries them.
RUN apk upgrade --no-cache brotli-libs busybox busybox-binsh curl libcrypto3 libcurl libssl3 ssl_client
# The pinned Caddy binary carries a file capability that fails under cap_drop ALL; drop it.
RUN setcap -r /usr/bin/caddy \
 && mkdir -p /data /config \
 && chown 65532:65532 /data /config
COPY --from=build /src/dist/sspc-web/browser /srv
COPY Caddyfile /etc/caddy/Caddyfile
VOLUME ["/data", "/config"]
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
