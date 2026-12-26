# Stage 1: Build Frontend (React + Vite + Tailwind)
FROM node:22-slim AS frontend-builder

WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

# Stage 2: Runtime (Express API + Static Frontend + SQLite)
FROM node:22-slim

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/app/data/database.sqlite \
    FRONTEND_DIST=/app/frontend/dist \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

COPY backend/package*.json ./backend/
RUN npm --prefix /app/backend ci --omit=dev

RUN /app/backend/node_modules/.bin/playwright install --with-deps chromium \
    && rm -rf /var/lib/apt/lists/*

COPY backend/src ./backend/src
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

RUN mkdir -p /app/data

EXPOSE 3000

CMD ["node", "backend/src/server.js"]
