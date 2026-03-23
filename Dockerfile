FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install

COPY tsconfig.json ./
COPY src ./src
COPY public ./public
COPY tests ./tests

EXPOSE 3000
CMD ["npm", "run", "dev"]
