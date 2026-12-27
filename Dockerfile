FROM node:26-alpine

WORKDIR /app

# Install production dependencies first, so this layer is cached until package*.json changes
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Only the application code; env vars come from docker compose, never a .env file
COPY src/ ./src/
COPY public ./public

ENV NODE_ENV=production
EXPOSE 3000

USER node
CMD ["node", "src/server.js"]
