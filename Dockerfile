# Três Eras for Google Cloud Run: one Node process gives out the page and runs the matches
# that people play with each other.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json vite.config.ts vite.server.config.ts index.html ./
COPY src src
COPY server server
COPY data data
COPY assets assets
COPY public public
RUN npx vite build && npx vite build --config vite.server.config.ts
# Packed once here, so that nothing is packed again at every visit.
RUN find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.glb' -o -name '*.webmanifest' \) -exec gzip -9 -k {} +

# The server is a single file with all it needs: no packages are installed here.
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=build /app/dist dist
COPY --from=build /app/dist-server dist-server
USER node
EXPOSE 8080
CMD ["node", "dist-server/index.js"]
