import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ensurePort } from './port.mjs';

const holder = {
  kind: 'process',
  pid: 4242,
  command: 'node backend',
  cwd: '/work/other',
  mine: true,
};

/** Fake the world: the port is busy until `stop` is called, unless `stubborn`. */
function world(over = {}) {
  const w = {
    busy: true,
    stopped: [],
    said: [],
    asked: [],
    deps: {
      isFree: async () => !w.busy,
      holderOf: async () => (w.busy ? holder : undefined),
      ask: async q => {
        w.asked.push(q);
        return over.answer ?? 'n';
      },
      stop: async h => {
        w.stopped.push(h);
        if (!over.stubborn) w.busy = false;
      },
      say: m => w.said.push(m),
      sleep: async () => {},
      env: over.env ?? {},
      interactive: over.interactive ?? true,
    },
  };
  return w;
}

test('T-CNV-APP-4 a free port is used as it is, without asking', async () => {
  const w = world();
  w.busy = false;
  assert.equal(await ensurePort(7007, 'the backend', w.deps), true);
  assert.deepEqual(w.asked, []);
});

test('T-CNV-APP-4 a busy port is named, and a refusal aborts and stops nothing', async () => {
  const w = world({ answer: 'n' });
  assert.equal(await ensurePort(7007, 'the backend', w.deps), false);
  assert.match(w.said.join('\n'), /4242/);
  assert.match(w.said.join('\n'), /\/work\/other/);
  assert.deepEqual(w.stopped, []);
});

test('T-CNV-APP-4 with no terminal and no answer it aborts and stops nothing', async () => {
  const w = world({ interactive: false });
  assert.equal(await ensurePort(7007, 'the backend', w.deps), false);
  assert.deepEqual(w.asked, []);
  assert.deepEqual(w.stopped, []);
  assert.match(w.said.join('\n'), /ON_PORT_BUSY=stop/);
});

test('T-CNV-APP-4 a process of another user is never offered for stopping', async () => {
  const w = world({ answer: 'y' });
  w.deps.holderOf = async () => ({ ...holder, mine: false });
  assert.equal(await ensurePort(7007, 'the backend', w.deps), false);
  assert.deepEqual(w.asked, []);
  assert.deepEqual(w.stopped, []);
});

test('T-CNV-APP-4 a port that is busy for an unknown reason aborts', async () => {
  const w = world({ answer: 'y' });
  w.deps.holderOf = async () => undefined;
  assert.equal(await ensurePort(7007, 'the backend', w.deps), false);
  assert.deepEqual(w.stopped, []);
});

test('T-CNV-APP-5 a yes stops the holder and carries on once the port is free', async () => {
  const w = world({ answer: 'y' });
  assert.equal(await ensurePort(7007, 'the backend', w.deps), true);
  assert.deepEqual(w.stopped, [holder]);
});

test('T-CNV-APP-5 ON_PORT_BUSY=stop answers yes without asking, and abort answers no', async () => {
  const yes = world({ env: { ON_PORT_BUSY: 'stop' }, interactive: false });
  assert.equal(await ensurePort(7007, 'the backend', yes.deps), true);
  assert.deepEqual(yes.asked, []);
  const no = world({ env: { ON_PORT_BUSY: 'abort' } });
  assert.equal(await ensurePort(7007, 'the backend', no.deps), false);
  assert.deepEqual(no.stopped, []);
});

test('T-CNV-APP-5 says so when the port does not free up after the holder was stopped', async () => {
  const w = world({ answer: 'y', stubborn: true });
  assert.equal(await ensurePort(7007, 'the backend', w.deps), false);
  assert.match(w.said.join('\n'), /still in use/);
});

test('T-CNV-APP-5 a container is named as a container', async () => {
  const w = world({ answer: 'y' });
  const box = { kind: 'container', name: 'decisions-app-1', mine: true };
  w.deps.holderOf = async () => (w.busy ? box : undefined);
  assert.equal(await ensurePort(7007, 'the backend', w.deps), true);
  assert.match(w.said.join('\n'), /container decisions-app-1/);
  assert.deepEqual(w.stopped, [box]);
});
