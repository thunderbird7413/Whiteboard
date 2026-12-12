FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build
ENV PORT=8765
EXPOSE 8765
USER node
CMD ["node","server.cjs"]
