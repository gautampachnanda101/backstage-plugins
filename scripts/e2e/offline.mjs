// Offline end-to-end run (TST-CI-6, ADR019 §1): no request may leave localhost. This file holds the logic that
// both halves share: the browser rule (isLocalUrl) and the backend half, a proxy that refuses everything and
// records what it was asked for.
import { appendFileSync } from 'node:fs';
import http from 'node:http';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** True for URLs that stay on this machine or in the page itself. */
export function isLocalUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (['data:', 'about:'].includes(url.protocol)) return true;
  if (url.protocol === 'blob:') return isLocalUrl(value.slice('blob:'.length));
  return LOCAL_HOSTS.has(url.hostname);
}

/** The attempts a proxy log holds, one per line. */
export function attemptsIn(text) {
  return text.split('\n').filter(Boolean);
}

/** Stops a server and waits until it has let go of its port. */
const closeServer = server => new Promise(done => server.close(() => done()));

/** Starts a proxy that answers 403 to everything and appends each attempt to `log`. `/__health` answers 200. */
export async function startRefusingProxy({ port, log }) {
  const record = line => appendFileSync(log, `${line}\n`);
  const server = http.createServer((req, res) => {
    if (req.url === '/__health') {
      res.writeHead(200).end('ok');
      return;
    }
    record(`HTTP ${req.url}`);
    res.writeHead(403).end('offline run: external requests are refused');
  });
  server.on('connect', (req, socket) => {
    record(`CONNECT ${req.url}`);
    socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  });
  await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
  return { port: server.address().port, close: () => closeServer(server) };
}
