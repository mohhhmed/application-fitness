FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

# 8081 : serveur Metro (bundler JavaScript d'Expo)
EXPOSE 8081

CMD ["sh", "scripts/docker-start.sh"]
