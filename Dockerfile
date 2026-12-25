FROM node:24-bookworm-slim AS build
WORKDIR /opt/pi
COPY package*.json ./
RUN npm ci --ignore-scripts --no-fund --no-audit
COPY . .
RUN npm run build && npm prune --omit=dev --ignore-scripts

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git bash tini && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /data /workspace /opt/pi && chown node:node /data /workspace
WORKDIR /opt/pi
COPY package.json ./
COPY --from=build /opt/pi/node_modules ./node_modules
COPY server ./server
COPY shared ./shared
COPY docs ./docs
COPY --from=build /opt/pi/web/app.js ./web/
COPY web/index.html web/pi.svg web/styles.css ./web/
ENV NODE_ENV=production PI_HOST=0.0.0.0 PI_DATA=/data PI_WORKSPACE=/workspace PORT=8787
USER node
EXPOSE 8787
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s CMD node -e "fetch('http://127.0.0.1:8787/healthz').then(r=>process.exit(r.ok?0:1))"
ENTRYPOINT ["/usr/bin/tini","--"]
CMD ["node","server/main.ts"]
