import { detectTags } from './autoTags';

describe('detectTags', () => {
  it('T-COM-TAG-1 tags the technologies a record is about, strongest first', () => {
    expect(
      detectTags(
        'Use Postgres for the ledger',
        'We considered DynamoDB and Kafka. Postgres gives us ACID transactions. We run on Kubernetes (k8s).',
      ),
    ).toEqual(['postgresql', 'kubernetes']);
  });

  it('T-COM-TAG-2 ignores a passing mention, partial words and hyphenated names', () => {
    expect(
      detectTags('Pick a store', 'Maybe redis. Also restful-ish things.'),
    ).toEqual([]);
    expect(
      detectTags('x', 'The word cassandrafoo and re-kafka-d do not count'),
    ).toEqual([]);
  });

  it('T-COM-TAG-3 matches multi-word and symbol terms and keeps at most eight tags', () => {
    expect(detectTags('Adopt GitHub Actions for CI/CD', '')).toEqual(['ci-cd']);
    const many = [
      'kafka',
      'redis',
      'docker',
      'terraform',
      'graphql',
      'grpc',
      'oauth',
      'react',
      'rust',
    ]
      .map(t => `${t} ${t}`)
      .join(' ');
    expect(detectTags('', many)).toHaveLength(8);
  });
});
