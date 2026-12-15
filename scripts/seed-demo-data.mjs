#!/usr/bin/env node
/*
 * Puts example announcements and playlists into the running demo backend, so those pages are not empty.
 * The demo database lives in memory, so `./yarnw dev` runs this after every start. It is safe to run twice.
 * Usage: node scripts/seed-demo-data.mjs [backendUrl]
 */

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { httpBase } from './lib/args.mjs';

export const ANNOUNCEMENTS = [
  {
    title: 'Decision records are now part of the developer portal',
    excerpt:
      'ADRs and RFCs from git show up in the catalog, with health and adoption metrics.',
    body: 'Every ADR and RFC in your repositories is now a catalog entity. Open **Decisions** in the sidebar to explore them, or look at the Decisions card on a component.',
    category: 'platform',
  },
  {
    title: 'RFC review week: 7 to 11 December',
    excerpt: 'Open RFCs get a final comment period this week.',
    body: 'RFCs in review move to **Final comment period** on Monday. Add your comments in the pull request before Friday.',
    category: 'process',
  },
  {
    title: 'Event backbone decision accepted',
    excerpt: 'Kafka was chosen over Pulsar for the event backbone.',
    body: 'See the accepted ADR *Kafka or Pulsar for the event backbone* for the options we considered and why.',
    category: 'architecture',
  },
  {
    title: 'Tech radar refreshed for Q4',
    excerpt: 'OpenTelemetry moves to Adopt.',
    body: 'The Q4 radar is out. Check the **Tech Radar** page for what moved.',
    category: 'platform',
  },
];

export const PLAYLISTS = [
  {
    name: 'Payments platform essentials',
    description:
      'What to read and use when you start on the payments platform.',
    owner: 'group:default/payments',
    entities: [
      'system:default/payments',
      'component:default/payments-api',
      'component:default/ledger-service',
    ],
  },
  {
    name: 'Onboarding: where decisions live',
    description:
      'Services whose decision records new joiners should read first.',
    owner: 'group:default/platform',
    entities: [
      'component:default/checkout-web',
      'component:default/platform-gateway',
    ],
  },
];

async function main(base) {
  const guest = await (await fetch(`${base}/api/auth/guest/refresh`)).json();
  const headers = {
    Authorization: `Bearer ${guest.backstageIdentity.token}`,
    'Content-Type': 'application/json',
  };
  const call = async (method, path, body) => {
    const res = await fetch(`${base}/api${path}`, {
      method,
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok)
      throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    const text = await res.text();
    return text ? JSON.parse(text) : undefined;
  };

  const existing = await call('GET', '/announcements/announcements?max=1');
  if (!(existing.results ?? existing).length) {
    // an announcement's category must exist first; it is referred to by its slug
    for (const slug of new Set(ANNOUNCEMENTS.map(a => a.category))) {
      await call('POST', '/announcements/categories', {
        title: slug.charAt(0).toUpperCase() + slug.slice(1),
      });
    }
    for (const a of ANNOUNCEMENTS) {
      await call('POST', '/announcements/announcements', {
        ...a,
        publisher: 'group:default/platform',
        active: true,
        start_at: new Date().toISOString(),
      });
    }
    console.log(`Seeded ${ANNOUNCEMENTS.length} announcements`);
  }

  const names = new Set((await call('GET', '/playlist/')).map(p => p.name));
  for (const { entities, ...p } of PLAYLISTS) {
    if (names.has(p.name)) continue;
    const id = await call('POST', '/playlist/', { ...p, public: true });
    await call('POST', `/playlist/${id}/entities`, entities);
    console.log(`Seeded playlist ${p.name}`);
  }
}

/** Waits until the backend answers, then seeds. Gives up quietly: the demo works without the extra data. */
export async function seedWhenReady(
  address,
  { tries = 90, delayMs = 2000 } = {},
) {
  const base = httpBase(address);
  for (let i = 0; i < tries; i += 1) {
    try {
      await main(base);
      return true;
    } catch (e) {
      if (i === tries - 1 || process.env.DEBUG_SEED)
        console.warn(`Demo data: ${e.message}`);
      await new Promise(r => setTimeout(r, delayMs));
    }
  }
  console.warn(
    'Demo data: the backend never became ready, so nothing was seeded.',
  );
  return false;
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  seedWhenReady(process.argv[2] ?? 'http://localhost:7007').then(ok =>
    process.exit(ok ? 0 : 1),
  );
}
