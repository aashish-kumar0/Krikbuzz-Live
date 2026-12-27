FROM node:22-bookworm AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY client ./client
COPY public ./public
COPY build.js game.js ./
RUN npm run build && npm prune --omit=dev
FROM node:22-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY src ./src
COPY scripts ./scripts
COPY package*.json server.js game.js ai.js admin.js ./
RUN mkdir /data && chown node:node /data
ENV DB=/data/live.sqlite PORT=3000
USER node
EXPOSE 3000
CMD ["node","server.js"]
