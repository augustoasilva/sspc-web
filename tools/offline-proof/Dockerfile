# Test-only counter proxy image (contracts/http-serving.md §Files). Never served to users and
# never part of a production image. Node only: npm and npx are removed.
FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
# Patched Alpine packages with the fixed versions of the CI scan (busybox, openssl): the base image is pinned,
# so these are upgraded explicitly. Remove this line when the pinned Node image carries them.
RUN apk upgrade --no-cache busybox busybox-binsh libcrypto3 libssl3 ssl_client
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
 && rm -rf /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg /usr/local/bin/corepack
WORKDIR /app
COPY tools/offline-proof/counter-proxy.mjs tools/offline-proof/count.mjs ./
USER 65532:65532
ENTRYPOINT ["node", "/app/counter-proxy.mjs"]
