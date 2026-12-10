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
COPY server/docker-entrypoint.sh /app/server/docker-entrypoint.sh
RUN chmod +x /app/server/docker-entrypoint.sh
WORKDIR /app/server
ENV NODE_ENV=production
ENV PORT=8080
ENV SERVE_WEB=true
ENV DEMO_LOGIN=true
ENV ALLOW_SEED_RESET=false
ENV COOKIE_SECURE=true
ENV DB_PATH=/data/sepordan.sqlite
ENV CORS_ORIGINS=https://farmers.signalgod.com
EXPOSE 8080
ENTRYPOINT ["./docker-entrypoint.sh"]
