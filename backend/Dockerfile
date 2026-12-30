# Talentera backend image for AWS ECS Fargate.
# Debian (not Alpine) because pdf-parse uses prebuilt canvas binaries. Node 22+ is required by @google-cloud/storage 8.
FROM node:22-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --chown=node:node . .
# In ECS a persistent EFS volume is mounted here; this keeps the image usable without it too.
RUN mkdir -p uploads && chown node:node uploads

# Turns the APP_ENV secret (the whole .env text) into normal environment variables before any app code runs.
ENV NODE_OPTIONS="--require /app/config/loadSecrets.js"

USER node
EXPOSE 5000
CMD ["node", "server.js"]
