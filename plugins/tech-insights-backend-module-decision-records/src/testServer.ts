import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A catalog stand-in for tests: answers every request with the given JSON and records the URLs it was asked for. */
export async function startCatalog(body: unknown) {
  const urls: string[] = [];
  const server: Server = createServer((req, res) => {
    urls.push(String(req.url));
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(body));
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${
    (server.address() as AddressInfo).port
  }/api/catalog`;
  return {
    urls,
    base,
    stop: () => new Promise<void>(r => server.close(() => r())),
  };
}
