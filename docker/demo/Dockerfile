# The self-contained demo (ADR028, TST-IMG-10): Backstage's own image with our plugins in it (`base`), plus the example
# repositories, the example catalog and the demo settings. Built by `node scripts/image/run.mjs image`, which stages the three
# folders below; `base` is the stock target of the same `docker buildx bake` (scripts/image/plan.mjs).
FROM base
COPY --chown=node:node repos /data/repos
COPY --chown=node:node examples /data/examples
COPY --chown=node:node app-config.image.yaml app-config.demo.yaml ./
# the stand-in Confluence the demo publishes to (TST-IMG-37); it listens on all addresses only so that its port can be mapped
COPY --chown=node:node confluence.mjs /data/confluence.mjs
ENV CONFLUENCE_LOCAL_HOST=0.0.0.0
# where the demo writes the pull requests it would open: a folder only the app user owns, not a shared /tmp
USER root
RUN mkdir -p /data/pull-requests && chown node:node /data/pull-requests
# development lets the guest sign-in work. The demo has no real users and no secrets.
ENV NODE_ENV=development
# the base image already runs as node; saying so here keeps it true if the base changes
USER node
EXPOSE 7007 8099
# no app-config.production.yaml: it switches to Postgres. Without it the database is in memory.
CMD ["sh", "-c", "node /data/confluence.mjs & exec node packages/backend --config app-config.yaml --config app-config.local.yaml --config app-config.image.yaml --config app-config.demo.yaml"]
