import { MAX_HINTS } from '../../constants/compose-files.constants';
import type { StackHint } from '../../types/compose-files.types';
import { record } from '../json.utils';

import { resolved } from './compose-services.utils';

const IGNORED_IN_SWARM = [
  'container_name',
  'restart',
  'depends_on',
  'network_mode',
  'links',
  'privileged',
  'devices',
  'security_opt',
  'userns_mode',
  'cgroup_parent',
  'mem_limit',
  'cpus',
  'pids_limit',
];

/** At most {@link MAX_HINTS} hints, each of them once. */
export function stackHints(text: string): StackHint[] {
  const hints = new Map<string, StackHint>();

  for (const [service, raw] of Object.entries(record(resolved(text)['services']))) {
    const definition = record(raw);
    const add = (code: StackHint['code'], value: string): Map<string, StackHint> =>
      hints.set(JSON.stringify([code, service, value]), { code, service, value });

    if (definition['build'] !== undefined) add('build_unsupported', 'build');

    for (const key of IGNORED_IN_SWARM) {
      if (definition[key] !== undefined) add('ignored_option', key);
    }

    if (hints.size >= MAX_HINTS) break;
  }

  return [...hints.values()].slice(0, MAX_HINTS);
}
