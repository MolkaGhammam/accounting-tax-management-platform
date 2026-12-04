# ============================================
# Stage 1: Dependencies
# ============================================
FROM node:18-alpine AS dependencies

# Install build dependencies for native modules (bcryptjs, etc.)
RUN apk add --no-cache python3 make g++

WORKDIR /app

# Copy package files first for better layer caching
COPY package*.json ./

# Install production dependencies and clean cache
RUN npm ci --omit=dev && \
    npm cache clean --force

# ============================================
# Stage 2: Production Image
# ============================================
FROM node:18-alpine

# Add labels for image metadata
LABEL maintainer="Holland Backend" \
      version="1.0.0" \
      description="Holland Backend - Holland Platform API"

# Install dumb-init for proper signal handling
RUN apk add --no-cache dumb-init python3 libxml2-utils font-noto font-noto-arabic

WORKDIR /app

# Copy dependencies from build stage
COPY --from=dependencies /app/node_modules ./node_modules

# Copy package files
COPY package*.json ./

# Copy only necessary application files
COPY src ./src
COPY templates ./templates

# Set environment variables
ENV NODE_ENV=production \
    PORT=5000 \
    PAYSLIP_TEMPLATE_PATH=/app/templates/fiche-de-paie-template.xlsx

# Expose application port
EXPOSE 5000

# Add health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
    CMD node --input-type=module -e "import('http').then(http => http.default.get('http://localhost:5000/api/v1/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)}))"

# Use dumb-init to handle signals properly
ENTRYPOINT ["dumb-init", "--"]

# Start the application
CMD ["node", "src/server.js"]
