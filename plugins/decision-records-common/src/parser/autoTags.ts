/** Well-known IT terms and the tag each one earns. Terms are matched as whole words, case-insensitively. */
const VOCABULARY: Record<string, string[]> = {
  kafka: ['kafka'],
  rabbitmq: ['rabbitmq'],
  postgresql: ['postgres', 'postgresql'],
  mysql: ['mysql', 'mariadb'],
  mongodb: ['mongodb', 'mongo'],
  redis: ['redis'],
  dynamodb: ['dynamodb'],
  cassandra: ['cassandra'],
  elasticsearch: ['elasticsearch', 'opensearch'],
  kubernetes: ['kubernetes', 'k8s', 'helm'],
  docker: ['docker', 'container', 'containers'],
  terraform: ['terraform', 'opentofu', 'infrastructure as code'],
  aws: ['aws', 's3', 'ec2', 'eks'],
  azure: ['azure'],
  gcp: ['gcp', 'google cloud'],
  graphql: ['graphql'],
  grpc: ['grpc', 'protobuf'],
  rest: ['rest', 'restful', 'openapi'],
  oauth: ['oauth', 'oauth2', 'oidc', 'openid'],
  jwt: ['jwt', 'json web token'],
  saml: ['saml'],
  sso: ['sso', 'single sign-on'],
  microservices: ['microservice', 'microservices'],
  monolith: ['monolith', 'modular monolith'],
  'event-sourcing': ['event sourcing', 'event-sourcing', 'event sourced'],
  cqrs: ['cqrs'],
  saga: ['saga', 'sagas'],
  'api-gateway': ['api gateway', 'api-gateway'],
  'service-mesh': ['service mesh', 'istio', 'linkerd'],
  observability: [
    'observability',
    'opentelemetry',
    'tracing',
    'prometheus',
    'grafana',
  ],
  logging: ['logging', 'log aggregation'],
  'ci-cd': ['ci/cd', 'github actions', 'jenkins', 'continuous delivery'],
  react: ['react'],
  typescript: ['typescript'],
  java: ['java', 'jvm', 'spring boot'],
  go: ['golang'],
  rust: ['rust'],
  python: ['python'],
  kotlin: ['kotlin'],
  security: ['security', 'encryption', 'tls', 'mtls', 'threat model'],
  authentication: ['authentication', 'authn'],
  authorization: ['authorization', 'authz', 'rbac'],
  caching: ['caching', 'cache'],
  idempotency: ['idempotent', 'idempotency'],
  sql: ['sql'],
  nosql: ['nosql'],
  serverless: ['serverless', 'lambda'],
  messaging: ['message queue', 'sqs', 'pub/sub', 'pubsub'],
  websocket: ['websocket', 'websockets'],
  privacy: ['gdpr', 'pii'],
  compliance: ['pci', 'soc 2', 'hipaa'],
  'multi-tenancy': ['multi-tenant', 'multitenancy', 'multi-tenancy'],
  'feature-flags': ['feature flag', 'feature flags'],
  monorepo: ['monorepo'],
  testing: ['unit test', 'integration test', 'end-to-end test'],
  accessibility: ['accessibility', 'wcag'],
  performance: ['latency', 'throughput', 'performance'],
  scalability: ['scalability', 'horizontal scaling'],
  resilience: ['circuit breaker', 'retry', 'resilience'],
  migration: ['data migration', 'migration'],
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const PATTERNS = Object.entries(VOCABULARY).map(([tag, terms]) => ({
  tag,
  pattern: new RegExp(
    `(?<![\\w-])(?:${terms.map(escape).join('|')})(?![\\w-])`,
    'gi',
  ),
}));

const MAX_TAGS = 8;
const TITLE_WEIGHT = 3;
const MIN_SCORE = 2;

/**
 * Tags for the well-known technologies and practices a record talks about. A term in the title counts three,
 * one in the body counts one, and a tag needs a score of two, so a passing mention does not tag a record.
 * Returns the strongest few, strongest first.
 * @public
 */
export function detectTags(title: string, bodyText: string): string[] {
  return PATTERNS.map(({ tag, pattern }) => ({
    tag,
    score:
      (title.match(pattern)?.length ?? 0) * TITLE_WEIGHT +
      (bodyText.match(pattern)?.length ?? 0),
  }))
    .filter(t => t.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score || a.tag.localeCompare(b.tag))
    .slice(0, MAX_TAGS)
    .map(t => t.tag);
}
