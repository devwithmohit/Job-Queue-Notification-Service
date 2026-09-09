# Multi-Stage Production Container Build for Node.js 20 LTS (Alpine)

# ==========================================
# STAGE 1: Dependencies & Builder
# ==========================================
FROM node:20-alpine AS builder

WORKDIR /usr/src/app

# Install build essentials if native dependencies are compiled
RUN apk add --no-cache python3 make g++

# Copy package manifests
COPY package*.json ./

# Install all dependencies including devDependencies for build/testing
RUN npm install

# Copy full application source code
COPY . .

# Prune devDependencies to keep runtime slim
RUN npm prune --production

# ==========================================
# STAGE 2: Minimal Production Runtime
# ==========================================
FROM node:20-alpine AS runner

# Add dumb-init for proper Linux PID 1 signal forwarding (SIGTERM / SIGINT)
RUN apk add --no-cache dumb-init curl

ENV NODE_ENV=production
ENV PORT=3000

WORKDIR /usr/src/app

# Copy production node_modules and code from builder
COPY --from=builder --chown=node:node /usr/src/app/node_modules ./node_modules
COPY --from=builder --chown=node:node /usr/src/app/src ./src
COPY --from=builder --chown=node:node /usr/src/app/package*.json ./

# Switch to non-root user for security compliance
USER node

# Expose standard application port
EXPOSE 3000

# Docker healthcheck instruction
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -f http://localhost:3000/api/health || exit 1

# Execute through dumb-init for graceful shutdown
ENTRYPOINT ["/usr/bin/dumb-init", "--"]

CMD ["node", "src/app.js"]
