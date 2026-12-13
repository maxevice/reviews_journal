# Образ застосунку (ADR 0024). Версія Node — та сама, що в .node-version: міняти разом;
# розбіжність ловить `npm run build`.
FROM node:26.13.0-slim

WORKDIR /app

# Лише залежності виконання; install-скрипти вимкнено, як у .npmrc (ADR 0007).
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY src/ src/
COPY migrations/ migrations/

# Каталог для файлу БД належить непривілейованому користувачу node з офіційного образу.
# DB_PATH тут не задається: його задає середовище (ADR 0025), без нього застосунок не стартує.
RUN mkdir -p /app/data && chown node:node /app/data

USER node
ENV HOST=0.0.0.0
EXPOSE 3000

# Міграції структури — під час старту, як локально (ADR 0014, 0026).
CMD ["node", "src/server.js"]
