# Build stage
FROM node:22.13.1-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Production: Astro Node standalone (static assets + /api/*)
FROM node:22.13.1-alpine AS runtime
WORKDIR /app

COPY --from=build /app/dist ./dist

# Optional: mount ./data at runtime for APRS beacon JSON (aprs-worker on host/PM2)
ENV HOST=0.0.0.0
ENV PORT=80

EXPOSE 80

CMD ["node", "./dist/server/entry.mjs"]