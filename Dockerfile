# sprint-review as a web service: docker build -t sprint-review . && docker run -p 8080:8080 -e SPRINT_REVIEW_TOKEN=... -e GEMINI_API_KEY=... sprint-review
# See docs/server.md. Chromium is inside for screenshots.capture and the picture check's renders;
# pptxgenjs for deck.pptx. git for local repositories mounted at /repos.

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates chromium fonts-dejavu-core fonts-noto-color-emoji \
  && rm -rf /var/lib/apt/lists/* \
  && git config --system --add safe.directory '*'
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts \
  && npm install --no-save --ignore-scripts pptxgenjs@4 playwright-core@1 \
  && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY assets ./assets
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 SPRINT_REVIEW_CHROME=/usr/bin/chromium
USER node
WORKDIR /work
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["node", "/app/dist/cli.js"]
CMD ["serve"]
