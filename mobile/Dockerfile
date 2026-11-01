FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
# --legacy-peer-deps : certaines peer deps Expo (reanimated, worklets...) ne sont pas déclarées
RUN npm install --legacy-peer-deps --no-audit --no-fund

COPY . .

# 8081 : serveur Metro (bundler JavaScript d'Expo)
EXPOSE 8081

CMD ["sh", "scripts/docker-start.sh"]
