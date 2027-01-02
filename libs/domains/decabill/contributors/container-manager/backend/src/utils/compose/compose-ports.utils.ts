import type { PublishedPortRange } from '../../types/compose-files.types';
import { record } from '../json.utils';

import { resolved } from './compose-services.utils';
import { TooManyPortsError } from './too-many-ports-error.utils';

/** Longest port entry worth reading (`[<IPv6>]:65535-65535:65535-65535/tcp`). */
const MAX_PORT_ENTRY_LENGTH = 100;

/**
 * Ports the services publish, as sorted ranges that do not overlap. Entries with variables are skipped. Stops with
 * {@link TooManyPortsError} as soon as the entries add up to more than `limit` ports.
 */
export function publishedComposePorts(text: string, limit = Number.POSITIVE_INFINITY): PublishedPortRange[] {
  const ranges: PublishedPortRange[] = [];
  let total = 0;
  const add = (from: number, to: number, protocol: string): void => {
    if (!(Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to <= 65535 && to >= from)) return;

    total += to - from + 1;

    if (total > limit) throw new TooManyPortsError(`At most ${limit} published ports are allowed`);

    ranges.push({ protocol: protocol === 'udp' ? 'udp' : 'tcp', from, to });
  };

  for (const service of Object.values(record(resolved(text)['services']))) {
    const list = record(service)['ports'];

    for (const entry of Array.isArray(list) ? list : []) {
      if (entry && typeof entry === 'object') {
        const published = String(record(entry)['published'] ?? '');

        if (published.length > MAX_PORT_ENTRY_LENGTH) continue;

        const [from, to] = published.split('-').map(Number);

        add(from as number, to ?? (from as number), String(record(entry)['protocol'] ?? 'tcp'));
        continue;
      }

      const value = String(entry).trim();

      if (value.length > MAX_PORT_ENTRY_LENGTH) continue;

      const match = /^(?:\[?[0-9a-f.:]+\]?:)?(\d+)(?:-(\d+))?:\d+(?:-\d+)?(?:\/(tcp|udp))?$/i.exec(value);

      if (match) add(Number(match[1]), Number(match[2] ?? match[1]), (match[3] ?? 'tcp').toLowerCase());
    }
  }

  return mergePortRanges(ranges);
}

/** Sorted by protocol and port; overlapping and adjacent ranges become one. */
export function mergePortRanges(ranges: readonly PublishedPortRange[]): PublishedPortRange[] {
  const merged: PublishedPortRange[] = [];

  for (const range of [...ranges].sort((a, b) => a.protocol.localeCompare(b.protocol) || a.from - b.from)) {
    const last = merged[merged.length - 1];

    if (last && last.protocol === range.protocol && range.from <= last.to + 1) last.to = Math.max(last.to, range.to);
    else merged.push({ ...range });
  }

  return merged;
}

export function countPorts(ranges: readonly PublishedPortRange[]): number {
  return ranges.reduce((sum, range) => sum + range.to - range.from + 1, 0);
}

/** First port of merged ranges that a claim (without protocol: both) uses too; binary search. */
export function firstSharedPort(
  merged: readonly PublishedPortRange[],
  claim: { protocol?: 'tcp' | 'udp'; from: number; to: number },
): { protocol: 'tcp' | 'udp'; port: number } | null {
  for (const protocol of claim.protocol ? [claim.protocol] : (['tcp', 'udp'] as const)) {
    let low = 0;
    let high = merged.length;

    // First range that is not completely before the claim (tcp sorts before udp).
    while (low < high) {
      const middle = (low + high) >> 1;
      const range = merged[middle] as PublishedPortRange;

      if (range.protocol < protocol || (range.protocol === protocol && range.to < claim.from)) low = middle + 1;
      else high = middle;
    }

    const found = merged[low];

    if (found && found.protocol === protocol && found.from <= claim.to) {
      return { protocol, port: Math.max(found.from, claim.from) };
    }
  }

  return null;
}
