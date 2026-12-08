# Wayla API + worker image. Node 24 runs the TypeScript sources directly (type stripping), no build step.
FROM node:24-alpine
ENV NODE_ENV=production TZ=UTC
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY db ./db
RUN mkdir -p /data/media && chown -R node:node /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:8080/health || exit 1
CMD ["sh", "-c", "node src/migrate.ts && node src/server.ts"]
