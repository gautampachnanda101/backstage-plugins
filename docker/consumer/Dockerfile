# A fresh Backstage app that installs the plugins the way the user guide says (TST-REL-1, TST-REL-2).
FROM node:24-bookworm
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential python3 git ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /harness
# Only what the harness needs: the guide, the step reader, the Backstage release, and the app builder
COPY backstage.json ./backstage.json
COPY docs/user-guide/install.md docs/user-guide/tech-insights.md docs/user-guide/search.md docs/user-guide/cryptography.md docs/user-guide/confluence.md docs/user-guide/architecture.md ./docs/user-guide/
COPY docker/demo/local-readers.md ./docker/demo/local-readers.md
COPY docker/demo/topologue-modules.md ./docker/demo/topologue-modules.md
COPY scripts/consumer/steps.mjs scripts/consumer/pins.mjs scripts/consumer/make-app.mjs ./scripts/consumer/
COPY scripts/lib/args.mjs ./scripts/lib/
ENV CI=true \
    NODE_ENV=development \
    YARN_ENABLE_TELEMETRY=0 \
    YARN_ENABLE_IMMUTABLE_INSTALLS=false \
    YARN_NPM_MINIMAL_AGE_GATE=0
EXPOSE 13000 7007
CMD ["sh", "-c", "node scripts/consumer/make-app.mjs /app && cd /app && yarn start"]
