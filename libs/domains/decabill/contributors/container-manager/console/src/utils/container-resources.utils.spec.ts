import { resourceRows } from '../labels/container-resource-rows.labels';
import { RESOURCES } from '../testing/container-manager.testing';

import {
  buildResourceGroups,
  containerStatusKind,
  findComposeRef,
  findImageRef,
  isComposeEditable,
  isComposeNameValid,
  isComposeRemovable,
  isInternalNetwork,
  isRunning,
  mountedVolumeNames,
  networkIdsByName,
  parseDockerDate,
  pickRows,
  shortImageId,
} from './container-resources.utils';

const TITLES = { compose: 'Compose', container: 'Containers', image: 'Images', volume: 'Volumes', network: 'Networks' };
const ROWS = resourceRows(RESOURCES);

describe('container resources', () => {
  it('groups every resource type in a fixed order', () => {
    expect(buildResourceGroups(ROWS, '', TITLES).map(({ type }) => type)).toEqual([
      'compose',
      'container',
      'image',
      'volume',
      'network',
    ]);
    expect(buildResourceGroups(null, '', TITLES)).toEqual([]);
  });

  it('searches across all groups and drops the empty ones', () => {
    expect(buildResourceGroups(ROWS, ' SHOP_ ', TITLES).map(({ type, rows }) => [type, rows.length])).toEqual([
      ['volume', 1],
      ['network', 1],
    ]);
  });

  it('picks the rows of related resources', () => {
    expect(pickRows(ROWS, 'container', ['ctr-1', 'gone']).map(({ title }) => title)).toEqual(['shop-web-1']);
    expect(pickRows(null, 'container', ['ctr-1'])).toEqual([]);
    expect(networkIdsByName(RESOURCES, ['shop_default'])).toEqual(['net-1']);
    expect([networkIdsByName(RESOURCES, undefined), networkIdsByName(null, ['shop_default'])]).toEqual([[], []]);
    expect(
      mountedVolumeNames({
        mounts: [
          { type: 'volume', name: 'data', source: null, destination: '/data', readOnly: false },
          { type: 'bind', name: null, source: '/srv', destination: '/srv', readOnly: true },
        ],
      }),
    ).toEqual(['data']);
    expect(mountedVolumeNames({})).toEqual([]);
  });

  it('links only to what is listed', () => {
    expect(findImageRef(RESOURCES, 'sha256:img')).toEqual({ type: 'image', id: 'sha256:img' });
    expect(findComposeRef(RESOURCES, 'shop')).toEqual({ type: 'compose', id: 'shop' });
    expect([findImageRef(RESOURCES, 'x'), findImageRef(null, 'x'), findComposeRef(RESOURCES, null)]).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('maps the states of Docker', () => {
    expect(containerStatusKind({ state: 'exited', status: 'Exited (0)' })).toBe('stopped');
    expect(containerStatusKind({ state: '', status: 'Up 3 minutes' })).toBe('running');
    expect(containerStatusKind({ state: 'paused', status: '' })).toBe('paused');
    expect(containerStatusKind({ state: '', status: '' })).toBe('unknown');
    expect([isRunning({ state: 'running', status: '' }), isRunning({ state: 'dead', status: '' })]).toEqual([
      true,
      false,
    ]);
  });

  it('shortens the ids of images', () => {
    expect(shortImageId(`sha256:${'a'.repeat(64)}`)).toBe('a'.repeat(12));
  });

  it('parses the times of Docker', () => {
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

  it('knows which projects can be changed or removed here', () => {
    const owner = { module: 'application-store', label: 'Applications' };

    expect([isComposeEditable({ configFiles: ['a'] }), isComposeEditable({ configFiles: ['a', 'b'] })]).toEqual([
      true,
      false,
    ]);
    expect([
      isComposeRemovable({ owner: null }),
      isComposeRemovable({ owner }),
      isComposeRemovable({ owner: { ...owner, leftOver: true } }),
    ]).toEqual([true, false, true]);
    expect([isComposeNameValid(' my-app '), isComposeNameValid('Not valid'), isComposeNameValid('')]).toEqual([
      true,
      false,
      false,
    ]);
  });
});
