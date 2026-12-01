FROM node:22-bookworm-slim AS web-build
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM node:22-bookworm-slim AS server
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY server/package*.json ./server/
RUN cd server && npm ci
COPY server/ ./server/
COPY --from=web-build /app/web/dist ./web/dist
WORKDIR /app/server
ENV NODE_ENV=production
ENV PORT=8787
ENV DEMO_LOGIN=false
ENV ALLOW_SEED_RESET=false
ENV COOKIE_SECURE=true
ENV CORS_ORIGINS=http://localhost:8787
EXPOSE 8787
CMD ["npx", "tsx", "src/index.ts"]
