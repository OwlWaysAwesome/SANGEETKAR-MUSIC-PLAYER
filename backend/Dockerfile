FROM node:22-slim

# Install Python 3 + yt-dlp for reliable, non-blocking audio stream extraction
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    ca-certificates \
    curl \
    && pip3 install --no-cache-dir --break-system-packages yt-dlp \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm install --no-audit --no-fund --no-package-lock

COPY prisma ./prisma
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Default SQLite path for local/ephemeral runs (override with TURSO_DATABASE_URL in cloud)
ENV DATABASE_URL="file:./dev.db"
ENV NODE_ENV="production"
ENV PORT="3001"
ENV NODE_OPTIONS="--max-http-header-size=131072"

# Ensure SQLite tables exist if running without Turso
RUN npx prisma db push --skip-generate || true

EXPOSE 3001

CMD ["npm", "start"]
