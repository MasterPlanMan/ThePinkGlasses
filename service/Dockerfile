FROM node:24-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app

COPY service/package.json service/package-lock.json ./service/
RUN cd service && npm ci --omit=dev && npm cache clean --force

COPY helper.cjs openai-provider.cjs prompt.json ./
COPY service/server.cjs service/ledger.cjs service/usage-report.cjs ./service/

RUN mkdir -p /data && chown node:node /data
USER node
WORKDIR /app/service

EXPOSE 43129
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:43129/healthz').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["node", "server.cjs"]
