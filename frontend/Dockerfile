FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# --- build (the real secrets are only read when the server runs)
FROM node:24-slim AS build
WORKDIR /app
ENV NEXT_OUTPUT=standalone NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Next.js evaluates the routes during the build and they want a secret: a dummy one, not kept in the image
RUN NEXTAUTH_SECRET=build-only npm run build

# --- self-contained server
FROM node:24-slim
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3001
WORKDIR /app
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY docker/entrypoint.sh /entrypoint.sh
EXPOSE 3001
# reads the secrets made by the backend container, then drops its root rights (see docker/entrypoint.sh)
ENTRYPOINT ["/entrypoint.sh"]
CMD ["node", "server.js"]
