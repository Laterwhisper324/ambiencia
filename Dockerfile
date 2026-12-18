# ==============================================================================
# Stage 1: Build Frontend (React + Vite + TypeScript + Tailwind)
# ==============================================================================
FROM node:22-bookworm-slim AS client-builder

WORKDIR /app/client
COPY client/package*.json ./
RUN npm install --include=dev --no-audit --no-fund
COPY client/ ./
RUN npm run build

# ==============================================================================
# Stage 2: Build Backend (Node.js 22+ node:sqlite + Express + Socket.IO)
# ==============================================================================
FROM node:22-bookworm-slim AS server-builder

WORKDIR /app/server
COPY server/package*.json ./
RUN npm install --include=dev --no-audit --no-fund
COPY server/ ./
RUN npm run build && npm prune --omit=dev

# ==============================================================================
# Stage 3: Production Runtime (Continuous Node 22 Process)
# ==============================================================================
FROM node:22-bookworm-slim AS runner

ENV NODE_ENV=production
ENV PORT=10000
ENV UPLOAD_DIR=/data/uploads
ENV DATABASE_PATH=/data/ambiencia.sqlite

WORKDIR /app

# Copy compiled frontend static bundle
COPY --from=client-builder /app/client/dist ./client/dist

# Copy compiled backend and production node_modules
COPY --from=server-builder /app/server/package*.json ./server/
COPY --from=server-builder /app/server/node_modules ./server/node_modules
COPY --from=server-builder /app/server/dist ./server/dist

# Create persistent volume mount directory
RUN mkdir -p /data/uploads

WORKDIR /app/server
EXPOSE 10000

CMD ["node", "dist/index.js"]
