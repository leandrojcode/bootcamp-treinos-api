FROM node:24-slim AS base

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN corepack enable && corepack prepare pnpm@10.30.0 --activate

WORKDIR /app

COPY package.json pnpm-lock.yaml prisma.config.ts ./
COPY prisma ./prisma/

# ------- Dependencies -------
FROM base AS deps

RUN pnpm install --frozen-lockfile

# ------- Build -------
FROM deps AS build

COPY . .

RUN DATABASE_URL="postgresql://placeholder:placeholder@localhost:5432/postgres" pnpm exec prisma generate && pnpm run build && rm -rf dist/src/generated && cp -r src/generated dist/src/generated

# ------- Production -------
FROM base AS production

ENV NODE_ENV=production

RUN pnpm install --frozen-lockfile --prod --ignore-scripts

COPY --from=build /app/dist ./dist

EXPOSE 3000

CMD ["node", "dist/src/index.js"]