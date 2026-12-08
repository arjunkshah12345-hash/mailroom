FROM oven/bun:1.4-alpine
WORKDIR /app
COPY package.json bun.lock* ./
RUN bun install --production --frozen-lockfile
COPY src ./src
ENV DATABASE_PATH=/data/mailroom.db PORT=3000
VOLUME /data
EXPOSE 3000
USER bun
CMD ["bun", "src/index.ts"]
