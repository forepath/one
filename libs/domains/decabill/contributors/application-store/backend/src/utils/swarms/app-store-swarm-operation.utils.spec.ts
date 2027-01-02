import type { SwarmServiceRuntime } from '@decabill/container-manager-api';

import type { SwarmCrashWatch } from '../../types/app-store-swarm-operation.types';

import {
  crashedService,
  crashSentence,
  onlySettles,
  openAnswers,
  stableAfter,
  watchCrashes,
} from './app-store-swarm-operation.utils';

const service = (name: string, more: Partial<SwarmServiceRuntime> = {}): SwarmServiceRuntime => ({
  service: name,
  running: 1,
  lost: { down: 0, unknown: 0 },
  wanted: 1,
  completed: null,
  updating: false,
  tasks: [`${name}-1`],
  error: null,
  failures: [],
  unsteady: false,
  ...more,
});

/** Looks every five seconds, as the process does that follows an operation; the second in which it gives up. */
function givesUp(look: (second: number) => SwarmServiceRuntime[], seconds: number, before: string[] = []) {
  let watch: SwarmCrashWatch | undefined;

  for (let second = 0; second <= seconds; second += 5) {
    const services = look(second);

    watch = watchCrashes(services, watch, second * 1000);

    if (crashedService(services, watch, before, second * 1000)) return second;
  }

  return null;
}

/** Ends with an error every few seconds until then; Docker remembers the last five. */
const crashing =
  (name: string, every: number, until = Infinity) =>
  (second: number) => {
    const count = Math.floor(Math.min(second, until) / every);
    const failures = Array.from({ length: Math.min(count, 5) }, (_, index) => `${name}-x${count - index}`);

    if (second >= until) return service(name, { failures, tasks: [`${name}-up`] });

    // It runs for a moment every time.
    return second % (2 * every) === 0
      ? service(name, { failures, tasks: [`${name}-${count}`] })
      : service(name, { failures, running: 0, tasks: [], error: 'task: non-zero exit (7)' });
  };

describe('containers that end with an error while an application starts', () => {
  const db = service('db');

  it('are given up after five minutes when everything else runs', () => {
    const web = crashing('web', 10);

    expect(givesUp((second) => [web(second), db], 900)).toBeGreaterThanOrEqual(300);
    expect(givesUp((second) => [web(second), db], 330)).not.toBeNull();
  });

  it('are given up after two minutes when everything they need ran before the change', () => {
    const web = crashing('web', 10);
    const at = givesUp((second) => [web(second), db], 900, ['web-0', 'db-1']);

    expect(at).toBeGreaterThanOrEqual(120);
    expect(at).toBeLessThanOrEqual(150);
  });

  it('may end a few times until their database answers', () => {
    // The worst of the official repository: 12 times in two minutes, also on a machine that needs twice as long.
    for (const factor of [1, 2]) {
      const web = crashing('web', 10, 122 * factor);

      expect(
        givesUp((second) => [web(second), service('db', { tasks: ['db-new'] })], 900, ['web-0', 'db-1']),
      ).toBeNull();
    }
  });

  it('are waited for while something else is downloaded or starts', () => {
    const web = crashing('web', 10);
    const loading = service('db', { running: 0, tasks: [] });

    expect(givesUp((second) => [web(second), second < 600 ? loading : db], 890)).toBeNull();
    expect(givesUp((second) => [web(second), second < 300 ? loading : db], 890)).toBeGreaterThanOrEqual(600);
  });

  it('are not waited for when the others fail as well', () => {
    const [web, worker] = [crashing('web', 10), crashing('worker', 40)];

    expect(givesUp((second) => [web(second), worker(second), db], 890)).not.toBeNull();
  });

  it('count only from the change on, and not when they are rare or over', () => {
    const old = service('web', { failures: ['a', 'b', 'c', 'd', 'e'] });

    expect(givesUp(() => [old, db], 900)).toBeNull();
    expect(givesUp((second) => [crashing('web', 200)(second), db], 890)).toBeNull();
  });

  it('have to run a little longer before they count as running', () => {
    const first = watchCrashes([service('web')], undefined, 0);

    expect(stableAfter(first)).toBe(10_000);
    expect(stableAfter(watchCrashes([service('web', { failures: ['a'] })], first, 5000))).toBe(30_000);
    expect(
      crashSentence({ service: 'web', failures: 7 }, [service('web', { error: '"task: non-zero exit (7)"' })]),
    ).toBe('web ends with an error again and again (7 times). Last message of Docker: task: non-zero exit (7)');
  });
});

describe('an operation that only waits for its containers', () => {
  it('can be replaced, and answers Docker has used are not given again', () => {
    const volumes = [{ key: 'data', action: 'empty' }] as never;
    const open = (status: string, phase?: 'settling' | 'deploying') => ({ status, progress: { phase, volumes } });

    expect(onlySettles(open('running', 'settling'))).toBe(true);
    expect(onlySettles(open('failed', 'settling'))).toBe(false);
    expect(onlySettles(open('running', 'deploying'))).toBe(false);
    expect(openAnswers(open('running', 'settling'))).toBeUndefined();
    expect(openAnswers(open('waiting', 'deploying'))).toBe(volumes);
    expect(openAnswers(null)).toBeUndefined();
  });
});
