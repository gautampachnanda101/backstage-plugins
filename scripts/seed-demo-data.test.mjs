import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seedWhenReady } from './seed-demo-data.mjs';

test('T-TST-ARG-5 the demo data is only sent to an http or https address', async () => {
  await assert.rejects(() => seedWhenReady('file:///etc/passwd'), /http/i);
  await assert.rejects(() => seedWhenReady('localhost:7007'), /http/i);
});
