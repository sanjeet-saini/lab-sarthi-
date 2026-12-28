FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY mobile/package.json ./mobile/package.json
RUN npm ci

FROM dependencies AS wa_dependencies
COPY scripts/whatsapp/package*.json ./scripts/whatsapp/
RUN npm ci --prefix scripts/whatsapp --omit=dev

FROM dependencies AS builder
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data \
    HOME=/data \
    TMPDIR=/data/tmp \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    NODE_OPTIONS=--max-old-space-size=768

# Use exactly the Chromium revision from the locked runtime package.
COPY --from=dependencies /app/node_modules/playwright-core /tmp/playwright-core
RUN node /tmp/playwright-core/cli.js install --with-deps chromium \
    && rm -rf /tmp/playwright-core /var/lib/apt/lists/* \
    && groupadd --gid 10001 app \
    && useradd --uid 10001 --gid app --no-create-home --shell /usr/sbin/nologin app \
    && install -d -o 10001 -g 10001 /data /data/tmp /data/reports /data/uploads

COPY --from=builder --chown=10001:10001 /app/.next/standalone ./
COPY --from=dependencies --chown=10001:10001 /app/node_modules/postgres ./node_modules/postgres
COPY --from=builder --chown=10001:10001 /app/.next/static ./.next/static
COPY --from=builder --chown=10001:10001 /app/public ./public
COPY --from=builder --chown=10001:10001 /app/scripts ./scripts
COPY --from=builder --chown=10001:10001 /app/src/server/db/migrations ./src/server/db/migrations
COPY --from=wa_dependencies --chown=10001:10001 /app/scripts/whatsapp/node_modules ./scripts/whatsapp/node_modules
USER 10001:10001
EXPOSE 3000
CMD ["node", "server.js"]
