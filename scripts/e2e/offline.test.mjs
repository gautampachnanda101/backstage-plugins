import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { attemptsIn, isLocalUrl, startRefusingProxy } from './offline.mjs';

test('T-TST-E2E-OFF-1 only localhost and data/blob/about URLs are local', () => {
  for (const url of [
    'http://localhost:13000/a',
    'http://127.0.0.1:7007/',
    'http://[::1]:1/',
    'data:text/plain,x',
    'blob:http://localhost:13000/1',
    'about:blank',
  ]) {
    assert.equal(isLocalUrl(url), true, url);
  }
  for (const url of [
    'https://fonts.googleapis.com/css',
    'http://localhost.evil.com/',
    'https://example.com:13000/',
    'ws://cdn.example/x',
    'not a url',
  ]) {
    assert.equal(isLocalUrl(url), false, url);
  }
});

test('T-TST-E2E-OFF-2 the refusing proxy answers 403, answers its health path, and records every attempt', async () => {
  const log = join(mkdtempSync(join(tmpdir(), 'proxy-')), 'attempts.log');
  const { port, close } = await startRefusingProxy({ port: 0, log });
  try {
    const health = await get(port, '/__health');
    assert.equal(health, 200);
    assert.equal(await get(port, 'http://example.invalid/a'), 403);
    const connect = await new Promise(resolve => {
      const socket = net.connect(port, '127.0.0.1', () =>
        socket.write('CONNECT example.invalid:443 HTTP/1.1\r\n\r\n'),
      );
      socket.once('data', d => {
        socket.destroy();
        resolve(String(d));
      });
    });
    assert.match(connect, /^HTTP\/1\.1 403/);
  } finally {
    await close();
  }
  assert.deepEqual(attemptsIn(readFileSync(log, 'utf8')), [
    'HTTP http://example.invalid/a',
    'CONNECT example.invalid:443',
  ]);
});

test('T-TST-E2E-OFF-3 a proxy that was never asked leaves no log, and attemptsIn ignores blank lines', async () => {
  const log = join(mkdtempSync(join(tmpdir(), 'proxy-')), 'attempts.log');
  const { close } = await startRefusingProxy({ port: 0, log });
  await close();
  assert.equal(existsSync(log), false);
  assert.deepEqual(attemptsIn('\n\n'), []);
});

function get(port, path) {
  return new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path }, res => {
        res.resume();
        resolve(res.statusCode);
      })
      .on('error', reject);
  });
}
