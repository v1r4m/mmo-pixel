# 두 이미지를 만든다. web: 화면과 창구(Caddy), server: 게임 서버
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/client/package.json apps/client/
COPY apps/server/package.json apps/server/
COPY packages/content/package.json packages/content/
COPY packages/shared/package.json packages/shared/
COPY tools/package.json tools/

FROM base AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm bake && pnpm --filter @caravan/client build

FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/client/dist /srv
EXPOSE 80

# Node가 .ts를 그대로 실행한다. node_modules 안의 .ts는 실행하지 못하므로 `pnpm deploy`로 옮기지 않는다
FROM base AS server
ENV NODE_ENV=production
RUN pnpm install --frozen-lockfile --prod --filter "@caravan/server..."
COPY packages packages
COPY apps/server apps/server
USER node
WORKDIR /app/apps/server
EXPOSE 2567
CMD ["node", "src/index.ts"]
