/*
 * Makes `yarn dev` and `yarn docker:demo` safe to run again (CNV-APP-3). When a port is held, it says what holds it and
 * asks whether to stop it and continue, or to abort. It never stops anything without a yes.
 */
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { createInterface } from 'node:readline/promises';

/** Says what holds the port, in words for the person at the terminal. */
function describeHolder(holder) {
  if (!holder) return 'something that could not be identified';
  if (holder.kind === 'container') return `the container ${holder.name}`;
  const where = holder.cwd ?? 'an unknown folder';
  return `${holder.command} (process ${holder.pid}, in ${where})`;
}

/** Gives a stopped holder up to ten seconds to let go of the port. */
async function waitUntilFree(port, deps) {
  for (let i = 0; i < 20; i++) {
    if (await deps.isFree(port)) return true;
    await deps.sleep(500);
  }
  return false;
}

/**
 * Makes sure the port is free. Returns true when the caller may carry on, false when it must abort.
 * `deps` is the world it works in, so that the decision can be tested without touching a real process.
 */
export async function ensurePort(port, what, deps) {
  if (await deps.isFree(port)) return true;
  const holder = await deps.holderOf(port);
  deps.say(
    `Port ${port}, which ${what} needs, is in use by ${describeHolder(
      holder,
    )}.`,
  );

  if (!holder || !holder.mine) {
    deps.say(
      'It is not something this command can stop for you. Stop it yourself, or choose another port, then run it again.',
    );
    return false;
  }
  let answer = deps.env.ON_PORT_BUSY;
  if (answer !== 'stop' && answer !== 'abort') {
    if (!deps.interactive) {
      deps.say(
        'Nothing was stopped. To stop it and continue without being asked, run again with ON_PORT_BUSY=stop.',
      );
      return false;
    }
    const reply = await deps.ask('Stop it and continue? [y/N] ');
    answer = /^y(es)?$/i.test(reply.trim()) ? 'stop' : 'abort';
  }
  if (answer === 'abort') {
    deps.say('Aborted. Nothing was stopped.');
    return false;
  }
  deps.say(
    `Stopping ${holder.kind === 'container' ? holder.name : holder.pid} ...`,
  );
  await deps.stop(holder);
  if (await waitUntilFree(port, deps)) return true;
  deps.say(
    `Port ${port} is still in use after stopping it. Nothing else was stopped.`,
  );
  return false;
}

const sh = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  return r.status === 0 ? r.stdout : '';
};

const canBind = (port, host) =>
  new Promise(done => {
    const s = createServer()
      .once('error', e => done(e.code === 'EAFNOSUPPORT'))
      .once('listening', () => s.close(() => done(true)))
      .listen(port, host);
  });

/** The real world: ports, lsof, docker, signals and the terminal. */
export function realDeps(env = process.env) {
  return {
    env,
    interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
    say: m => console.log(m),
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    isFree: async port =>
      (await canBind(port, '0.0.0.0')) && (await canBind(port, '::')),
    holderOf: async port => {
      const box = sh('docker', [
        'ps',
        '--filter',
        `publish=${port}`,
        '--format',
        '{{.Names}}',
      ])
        .split('\n')
        .find(Boolean);
      if (box) return { kind: 'container', name: box, mine: true };
      const out = sh('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpcu']);
      const field = c =>
        out
          .split('\n')
          .find(l => l.startsWith(c))
          ?.slice(1);
      const pid = Number(field('p'));
      if (!pid) return undefined;
      const cwd = sh('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'])
        .split('\n')
        .find(l => l.startsWith('n'))
        ?.slice(1);
      return {
        kind: 'process',
        pid,
        command: field('c'),
        cwd,
        mine: Number(field('u')) === process.getuid?.(),
      };
    },
    stop: async h => {
      if (h.kind === 'container') sh('docker', ['stop', h.name]);
      else process.kill(h.pid, 'SIGTERM');
    },
    ask: async question => {
      const rl = createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      try {
        return await rl.question(question);
      } finally {
        rl.close();
      }
    },
  };
}
