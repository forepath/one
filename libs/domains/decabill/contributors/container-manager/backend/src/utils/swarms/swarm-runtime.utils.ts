import type { SwarmServiceRuntime } from '@decabill/container-manager-api';
import { shellQuote } from '@forepath/decabill/backend/util-addon-scripts';

import { stackName } from './swarm-script-values.utils';

const SEPARATOR = '|';

/** Not when Docker ended it, for example because its health check failed for too long. */
function endedByItself(error: string): boolean {
  return /non-zero exit/i.test(error) && !/unhealthy/i.test(error);
}

/** State of every stack service of the swarm, or of one stack. */
export function swarmRuntimeScript(stack?: string): string {
  const filter = stack ? ` --filter ${shellQuote(`label=com.docker.stack.namespace=${stackName(stack)}`)}` : '';

  return [
    'set -e',
    `S=$(docker service ls -q${filter})`,
    `echo '@@stacks'; [ -z "$S" ] || docker service inspect $S --format '{{.Spec.Name}}|{{index .Spec.Labels "com.docker.stack.namespace"}}|{{if .UpdateStatus}}{{.UpdateStatus.State}}{{end}}'`,
    `echo '@@services'; docker service ls${filter} --format '{{.Name}}|{{.Replicas}}'`,
    `echo '@@tasks'; [ -z "$S" ] || docker service ps $S --no-trunc --format '{{.ID}}|{{.Name}}|{{.DesiredState}}|{{.CurrentState}}|{{.Node}}|{{.Error}}'`,
    `echo '@@nodes'; docker node ls --format '{{.Hostname}}|{{.Status}}'`,
  ].join('\n');
}

/** By stack. */
export function parseSwarmRuntime(raw: string): Map<string, SwarmServiceRuntime[]> {
  const sections = new Map<string, string[][]>();
  let current: string[][] = [];

  for (const line of raw.split('\n')) {
    if (line.startsWith('@@')) sections.set(line.slice(2).trim(), (current = []));
    else if (line.trim()) current.push(line.trim().split(SEPARATOR));
  }

  const nodes = (sections.get('nodes') ?? []).map(([name = '', state = '']) => ({ name, state: state.toLowerCase() }));
  /** Tasks only have the host name: of several servers with the same one, one that answers is enough. */
  const stateOfNode = (name: string): 'ready' | 'down' | 'unknown' => {
    const states = nodes.filter((node) => node.name === name).map(({ state }) => state);

    return states.includes('ready') ? 'ready' : states.includes('unknown') ? 'unknown' : states[0] ? 'down' : 'ready';
  };
  const counts = new Map((sections.get('services') ?? []).map(([name = '', replicas = '']) => [name, replicas]));
  const stacks = new Map<string, SwarmServiceRuntime[]>();

  for (const [name = '', stack = '', update = ''] of sections.get('stacks') ?? []) {
    if (!stack) continue;

    const count = /^(\d+)\/(\d+)(?:.*\((\d+)\/(\d+) completed\))?/.exec(counts.get(name) ?? '');
    const tasks = (sections.get('tasks') ?? []).filter(
      ([, task = '']) => task.replace(/^\s*\\_\s*/, '').replace(/\.[^.]+$/, '') === name,
    );
    const counted = tasks.filter(
      ([, , desired = '', state = '']) => /^running$/i.test(desired) && /^running\b/i.test(state),
    );
    const on = (wanted: string): string[][] =>
      counted.filter(([, , , , node = '']): boolean => stateOfNode(node) === wanted);
    const running = on('ready');
    const failures = tasks.filter(
      ([, , , state = '', , ...error]) => /^failed\b/i.test(state) && endedByItself(error.join(SEPARATOR)),
    );

    stacks.set(stack, [
      ...(stacks.get(stack) ?? []),
      {
        service: name.startsWith(`${stack}_`) ? name.slice(stack.length + 1) : name,
        running: running.length,
        lost: { down: on('down').length, unknown: on('unknown').length },
        wanted: Number(count?.[2] ?? 0),
        completed: count?.[4] === undefined ? null : Number(count[3]) >= Number(count[4]),
        updating: update === 'updating' || update.startsWith('rollback'),
        tasks: running.map(([id = '']) => id).sort(),
        error: tasks.map((task) => task.slice(5).join(SEPARATOR).trim()).find(Boolean) ?? null,
        failures: failures.map(([id = '']) => id),
        unsteady:
          running.length > 0 &&
          running.every(([, , , state = '']) => /\bseconds? ago$/i.test(state)) &&
          failures.filter(([, , , state = '']) => /(\bseconds?|\babout a minute|\b[1-5] minutes?) ago$/i.test(state))
            .length > 1,
      },
    ]);
  }

  return stacks;
}
