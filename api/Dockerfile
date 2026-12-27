# Build context is the repository ROOT (see docker-compose.yml / CI), so
# this image can COPY the shared proto/ directory as well as api/.
FROM node:22-alpine AS builder
WORKDIR /app
COPY api/package.json api/package-lock.json* ./
RUN npm install
COPY api/tsconfig.json ./
COPY api/src ./src
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY api/package.json api/package-lock.json* ./
RUN npm install --omit=dev && npm cache clean --force
COPY --from=builder /app/dist ./dist
COPY api/migrations ./migrations
COPY proto ./proto
EXPOSE 4000
CMD ["node", "dist/server.js"]
