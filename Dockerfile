# Três Eras for Google Cloud Run: the built page, served by nginx. The match runs on the
# phone, so there is no server of our own until the online matches of stage 2.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json vite.config.ts index.html ./
COPY src src
COPY data data
COPY assets assets
COPY public public
RUN npx vite build
# Packed once here, so that nothing is packed again at every visit.
RUN find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.glb' \) -exec gzip -9 -k {} +

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
# Cloud Run sends requests to 8080, where this image listens.
EXPOSE 8080
