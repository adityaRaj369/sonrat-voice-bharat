FROM node:22-alpine AS deps
WORKDIR /app
RUN apk add --no-cache build-base python3
ENV REDISMS_DISABLE_POSTINSTALL=true
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY web/package.json web/
COPY shared/package.json shared/
COPY ui/package.json ui/
RUN pnpm install --frozen-lockfile

FROM node:22-alpine AS builder
WORKDIR /app
# The proxy target is environment-specific.  Keep the local Docker default,
# but allow Cloud Build to bake the public API origin into the Next server.
ARG API_PROXY_ORIGIN=http://api:4000
ENV API_PROXY_ORIGIN=${API_PROXY_ORIGIN}
ARG NEXT_PUBLIC_DEPLOY_ENV=development
ENV NEXT_PUBLIC_DEPLOY_ENV=${NEXT_PUBLIC_DEPLOY_ENV}
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY --from=deps /app ./
COPY . .
RUN pnpm --filter @sonrat/shared build && pnpm --filter @sonrat/web build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
COPY --from=builder /app /app
WORKDIR /app/web
EXPOSE 3000
CMD ["pnpm", "start"]
