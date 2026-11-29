FROM node:20-alpine AS base
RUN apk add --no-cache build-base python3
ENV REDISMS_DISABLE_POSTINSTALL=true
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* turbo.json tsconfig.base.json ./
COPY config/package.json config/
COPY shared/package.json shared/
COPY database/package.json database/
COPY worker/package.json worker/
COPY api/package.json api/
COPY voice-runtime/package.json voice-runtime/
RUN pnpm install --frozen-lockfile --ignore-scripts

FROM base AS build
COPY --from=deps /app ./
COPY . .
RUN pnpm --filter @sonrat/shared build && \
    pnpm --filter @sonrat/config build && \
    pnpm --filter @sonrat/database build && \
    pnpm --filter @sonrat/worker build

FROM node:20-alpine AS runner
WORKDIR /app/worker
ENV NODE_ENV=production
COPY --from=build /app/worker/dist ./dist
COPY --from=build /app/worker/package.json ./package.json
COPY --from=build /app/worker/node_modules ./node_modules
COPY --from=build /app/node_modules /app/node_modules
COPY --from=build /app/shared /app/shared
COPY --from=build /app/config /app/config
COPY --from=build /app/database /app/database
CMD ["node", "dist/index.js"]
