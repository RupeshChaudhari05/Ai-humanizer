# ============================================================================
# AI Writing Platform — API Dockerfile (multi-stage, distroless runtime)
# ============================================================================
FROM node:20-bookworm-slim AS base
WORKDIR /app
RUN corepack enable

# ---- deps stage ----
FROM base AS deps
COPY package.json package-lock.json* ./
COPY prisma ./prisma
RUN npm ci --include=dev || npm install

# ---- build stage ----
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
RUN npm run build

# ---- prod deps ----
FROM base AS prod-deps
COPY package.json package-lock.json* ./
COPY prisma ./prisma
RUN npm ci --omit=dev && npx prisma generate

# ---- runtime (distroless, non-root) ----
FROM gcr.io/distroless/nodejs20-debian12 AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/package.json ./package.json
USER nonroot
EXPOSE 4000
CMD ["dist/main.js"]
