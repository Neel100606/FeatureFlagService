# Build context is the repository root, because demo-app depends on ../sdk.
FROM node:24-alpine AS build
ARG VITE_FLAGSHIP_URL=http://localhost:4000
ENV VITE_FLAGSHIP_URL=$VITE_FLAGSHIP_URL
WORKDIR /app
COPY sdk ./sdk
# The SDK's own dependencies (socket.io-client) must be installed where the SDK source lives.
RUN cd /app/sdk && npm ci
WORKDIR /app/demo-app
COPY demo-app/package.json demo-app/package-lock.json ./
RUN npm ci
COPY demo-app/ ./
RUN npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/demo-app/dist /usr/share/nginx/html
EXPOSE 80
