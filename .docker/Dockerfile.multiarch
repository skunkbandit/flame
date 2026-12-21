FROM node:22-alpine AS client-builder

WORKDIR /build/client

COPY client/package.json client/package-lock.json ./
RUN npm ci

COPY client/ ./
RUN npm run build

FROM node:22-alpine AS server-builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN apk add --no-cache --virtual .build-deps python3 make g++ \
    && npm ci --omit=dev \
    && apk del .build-deps

FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production
ENV VERSION=2.4.0

COPY --from=server-builder /app/node_modules ./node_modules
COPY package.json server.js api.js Socket.js Sockets.js ./
COPY controllers ./controllers
COPY db ./db
COPY middleware ./middleware
COPY models ./models
COPY routes ./routes
COPY utils ./utils
COPY --from=client-builder /build/client/build ./public

RUN mkdir -p /app/data && chown -R node:node /app/data

USER node

EXPOSE 5005

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5005) + '/api/config').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
