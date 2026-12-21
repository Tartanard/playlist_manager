# --- dependencies (with the tools to compile better-sqlite3 if no prebuilt binary fits)
FROM node:24-slim AS deps
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# --- yt-dlp: the official binary for the machine's processor
FROM node:24-slim AS ytdlp
# "latest" or a release such as 2026.12.01; to update: docker compose build --no-cache backend
ARG YTDLP_VERSION=latest
ARG TARGETARCH
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
RUN case "$TARGETARCH" in \
      arm64) file=yt-dlp_linux_aarch64 ;; \
      *) file=yt-dlp_linux ;; \
    esac \
 && if [ "$YTDLP_VERSION" = latest ]; then base=latest/download; else base="download/$YTDLP_VERSION"; fi \
 && curl -fsSL -o /yt-dlp "https://github.com/yt-dlp/yt-dlp/releases/$base/$file" \
 && chmod 755 /yt-dlp

# --- application
FROM node:24-slim
# ffmpeg and ffprobe: conversion to audio, cover and tags
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=ytdlp /yt-dlp /usr/local/bin/yt-dlp
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY scripts ./scripts
COPY docker ./docker
# /data: database and secrets; /shared: secrets for the frontend; /downloads: audio files (host folder)
# left to root: at the first start, docker/entrypoint.sh gives them to the owner of the host folder
RUN mkdir /data /shared /downloads /backups
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:4000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# starts as root to give the folders to the right user, then drops its rights (see docker/entrypoint.sh)
ENTRYPOINT ["/app/docker/entrypoint.sh"]
CMD ["node", "src/server.js"]
