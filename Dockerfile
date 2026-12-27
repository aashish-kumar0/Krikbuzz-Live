FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && mkdir /data && chown node:node /data
COPY public ./public
COPY server.js admin.js ai.js game.js ./
ENV DB=/data/live.sqlite PORT=3000 NODE_ENV=production
USER node
EXPOSE 3000
CMD ["npm","start"]
