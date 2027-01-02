import { isIP } from 'node:net';

import { PROTECTION_SOURCES } from '../../constants/network-ips-scripts.constants';
import {
  NETWORK_IPS_JAIL_PREFIX,
  NETWORK_IPS_PROTECTION_KEYS,
  type NetworkIpsProtectionKey,
} from '../../constants/network-ips.constants';
import type { IpsBlockedAddress, IpsHostState, IpsJailState } from '../../types/network-ips.types';

import { parseIpsHash } from './ips-files.utils';

export function parseIpsHostState(stdout: string): IpsHostState {
  const sections = new Map<string, string[]>();
  let current: string[] | null = null;

  for (const line of stdout.split('\n')) {
    const name = /^@@([a-z]+)$/.exec(line.trim())?.[1];

    if (name) {
      current = [];
      sections.set(name, current);
    } else if (line.trim()) {
      current?.push(line.trim());
    }
  }

  const first = (name: string): string => sections.get(name)?.[0] ?? '';
  const jailNames = first('jails')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  const { jails, blocked } = parseBlocked(sections.get('blocked') ?? [], first('offset'));

  return {
    installed: first('installed') === 'yes',
    ownInstall: first('own') === 'yes',
    version: /(\d+\.\d+(?:\.\d+)*)/.exec(first('version'))?.[1] ?? null,
    active: first('active') === 'yes',
    epoch: /^\d+$/.test(first('epoch')) ? first('epoch') : null,
    hash: parseIpsHash(first('hash')),
    tableLoaded: first('table') === 'yes',
    source: validSource(first('source')),
    sources: (sections.get('sources') ?? []).flatMap((line) => validSource(line) ?? []),
    foreignJails: jailNames.filter((name) => !name.startsWith(NETWORK_IPS_JAIL_PREFIX)).slice(0, 100),
    services: (sections.get('services') ?? []).flatMap((line) => {
      const [key, present, ...log] = line.split(' ');

      if (!(NETWORK_IPS_PROTECTION_KEYS as readonly string[]).includes(key)) return [];

      const logPath = log.join(' ');

      return [
        {
          key: key as NetworkIpsProtectionKey,
          present: present === 'yes',
          // Only patterns of the table above come back: the value ends up in the jail file.
          logPath: PROTECTION_SOURCES[key as NetworkIpsProtectionKey].logs?.includes(logPath) ? logPath : null,
        },
      ];
    }),
    jails,
    blocked,
  };
}

function parseBlocked(
  lines: readonly string[],
  offset: string,
): { jails: IpsJailState[]; blocked: IpsBlockedAddress[] } {
  const jails: IpsJailState[] = [];
  const blocked: IpsBlockedAddress[] = [];
  const zone = /^[+-]\d{4}$/.test(offset) ? `${offset.slice(0, 3)}:${offset.slice(3)}` : 'Z';
  const time = (value: string): string | null => {
    const date = new Date(`${value.replace(' ', 'T')}${zone}`);

    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  };

  for (const line of lines) {
    const jail = /^jail decabill-([a-z-]+)([ \d]*)$/.exec(line);

    if (jail) {
      const [totalFailed = 0, currentlyBlocked = 0, totalBlocked = 0] = jail[2].trim().split(' ').map(Number);

      jails.push({ key: jail[1], totalFailed, currentlyBlocked, totalBlocked });
      continue;
    }

    const row =
      /^([0-9a-fA-F.:]+)\s+(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) \+ (-?\d+) = (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)$/.exec(line);
    const owner = jails.at(-1);

    if (!row || !owner) continue;

    blocked.push({
      address: row[1].toLowerCase(),
      protection: owner.key,
      since: time(row[2]),
      until: Number(row[3]) < 0 ? null : time(row[4]),
    });
  }

  return { jails, blocked };
}

function validSource(value: string): string | null {
  return isIP(value) === 0 ? null : value.toLowerCase();
}
