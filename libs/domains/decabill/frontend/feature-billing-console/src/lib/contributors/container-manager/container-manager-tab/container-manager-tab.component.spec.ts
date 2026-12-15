import '@angular/localize/init';

import { RESOURCES } from '../state/container-manager.test-fixtures';

import {
  buildResourceGroups,
  containerStatusKind,
  formatBytes,
  isInternalNetwork,
  maskEnvValues,
  parseDockerDate,
  shortImageId,
  type ResourceRow,
} from './container-manager-tab.utils';

const TITLES = { compose: 'Compose', container: 'Containers', image: 'Images', volume: 'Volumes', network: 'Networks' };
const rowOf = (type: ResourceRow['ref']['type'], entry: unknown): ResourceRow => {
  const named = entry as { name?: string; id?: string; tags?: string[] };
  const title = named.name ?? named.tags?.[0] ?? named.id ?? '';

  return { ref: { type, id: title }, title, meta: '', aside: null, state: null, haystack: title.toLowerCase() };
};

describe('container manager tab helpers', () => {
  it('groups every resource type in a fixed order', () => {
    expect(buildResourceGroups(RESOURCES, '', rowOf, TITLES).map((group) => group.type)).toEqual([
      'compose',
      'container',
      'image',
      'volume',
      'network',
    ]);
    expect(buildResourceGroups(null, '', rowOf, TITLES)).toEqual([]);
  });

  it('searches across all groups and keeps the totals', () => {
    const groups = buildResourceGroups(RESOURCES, 'SHOP_', rowOf, TITLES);

    expect(groups.map((group) => [group.type, group.rows.length, group.total])).toEqual([
      ['volume', 1, 1],
      ['network', 1, 1],
    ]);
  });

  it('maps Docker states', () => {
    expect(containerStatusKind({ state: 'exited', status: 'Exited (0)' })).toBe('stopped');
    expect(containerStatusKind({ state: '', status: 'Up 3 minutes' })).toBe('running');
    expect(containerStatusKind({ state: 'paused', status: '' })).toBe('paused');
    expect(containerStatusKind({ state: '', status: '' })).toBe('unknown');
  });

  it('formats sizes and image ids', () => {
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(null)).toBe('-');
    expect(shortImageId(`sha256:${'a'.repeat(64)}`)).toBe('a'.repeat(12));
  });

  it('parses Docker timestamps', () => {
    expect(parseDockerDate('2026-05-13 02:21:49 +0000 UTC')?.toISOString()).toBe('2026-05-13T02:21:49.000Z');
    expect(parseDockerDate('2026-12-14T14:33:42.110609177Z')?.getUTCHours()).toBe(14);
    expect(parseDockerDate('0001-01-01T00:00:00Z')).toBeNull();
    expect(parseDockerDate('nonsense')).toBeNull();
  });

  it('marks networks without a route out as internal', () => {
    expect(isInternalNetwork({ internal: true, driver: 'bridge', name: 'backend' })).toBe(true);
    expect(isInternalNetwork({ internal: false, driver: 'null', name: 'none' })).toBe(true);
    expect(isInternalNetwork({ internal: false, driver: 'bridge', name: 'shop' })).toBe(false);
  });

  it('masks .env values but keeps keys and comments', () => {
    expect(maskEnvValues('# db\nDB_PASSWORD=secret\nEMPTY=\n\nPLAIN')).toBe(
      '# db\nDB_PASSWORD=••••••••\nEMPTY=••••••••\n\nPLAIN',
    );
  });
});
