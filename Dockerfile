# Build stage
FROM node:22.13.1-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Production: Caddy serves dist/client; internal Node handles /api/*
FROM caddy:2-alpine

COPY --from=node:22.13.1-alpine /usr/local/bin/node /usr/local/bin/node

WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/aprs-worker.mjs ./aprs-worker.mjs
COPY --from=build /app/src/lib/aprs-data-path.mjs ./src/lib/aprs-data-path.mjs
COPY --from=build /app/node_modules/aprs-parser ./node_modules/aprs-parser

COPY docker/Caddyfile.incontainer /etc/caddy/Caddyfile
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

ENV HOST=127.0.0.1
ENV PORT=4321
ENV APRS_DATA_DIR=/app/data
ENV APRS_SERVERS=rotate.aprs2.net,asia.aprs2.net
ENV APRS_FILTER=p/VU35KB

EXPOSE 80

CMD ["/entrypoint.sh"]