# Site image (contracts/http-serving.md §Site). Static files only: there is no build stage, and the
# named COPY lines below are the whole of /srv (SEC-005). Never COPY . . here.
FROM caddy:2.11.9@sha256:ba5419d52b77fc3e52d78418342ed27f009d9d36dbae790d12a5dfbbde1b4ab7
# Patched Alpine packages with the fixed versions of the CI scan (brotli, busybox, curl, openssl): the base image is pinned,
# so these packages are upgraded explicitly. Remove this line when the pinned Caddy image carries them.
RUN apk upgrade --no-cache brotli-libs busybox busybox-binsh curl libcrypto3 libcurl libssl3 ssl_client
# The pinned Caddy binary carries a file capability that fails under cap_drop ALL; drop it.
RUN setcap -r /usr/bin/caddy \
 && mkdir -p /data /config \
 && chown 65532:65532 /data /config
COPY index.html /srv/index.html
COPY links/ /srv/links/
COPY assets/ /srv/assets/
COPY Caddyfile /etc/caddy/Caddyfile
VOLUME ["/data", "/config"]
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
