import { installationPlaceText, settlingText } from '../labels/app-installation.labels';
import { targetsText } from '../labels/app-store-catalog.labels';
import { installation, swarmOverview, template, templatePort } from '../testing/application-store.testing';
import type { AppOperationKind, PortMode } from '../types/application-store.types';

import {
  installationActions,
  placeKey,
  placeOf,
  swarmHostOptions,
  swarmTemplate,
  targetsOf,
} from './app-store-targets.utils';

describe('application targets', () => {
  it('reads missing targets as a single server', () => {
    expect(targetsOf({})).toEqual(['server']);
    expect(targetsText({ targets: ['server', 'swarm'] })).toBe('Server, Swarm');
  });

  it('knows where an installation is', () => {
    expect(placeOf(installation())).toEqual({ swarmId: 'swarm-1' });
    expect(placeKey(placeOf(installation()))).toBe('swarm/swarm-1');
    expect(placeOf(installation({ swarm: null, subscriptionId: 'sub-1', itemId: 'item-1' }))).toEqual({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
    });
    expect(installationPlaceText(installation())).toBe('Swarm: production');
    expect(installationPlaceText(installation({ swarm: null }))).toBe('Server');
    expect(installationPlaceText(installation({ swarm: null, serverName: 'web-1' }))).toBe('Server: web-1');
  });

  it.each([
    [['localhost', 'address', 'public'], 'localhost', ['private', 'public'], 'private'],
    [['localhost', 'address'], 'localhost', ['private'], 'private'],
    [['private', 'public'], 'public', ['private', 'public'], 'public'],
  ] as Array<[PortMode[], PortMode, PortMode[], PortMode]>)(
    'ports in a swarm: %j with default %s becomes %j with %s',
    (modes, fallback, expected, expectedDefault) => {
      const [result] = swarmTemplate(template({ ports: [templatePort({ modes, default: fallback })] })).ports;

      expect(result.modes).toEqual(expected);
      expect(result.default).toBe(expectedDefault);
    },
  );

  it('offers what a waiting, running or blocked installation allows', () => {
    const waiting = (kind: 'install' | 'update') =>
      installation({ status: 'waiting', pendingOperation: { id: 'op', kind, status: 'waiting' } });

    expect(installationActions(waiting('install'), false)).toEqual({
      change: true,
      redeploy: true,
      update: false,
      remove: true,
    });
    expect(installationActions(waiting('update'), false)).toEqual({
      change: false,
      redeploy: false,
      update: false,
      remove: true,
    });
    expect(installationActions(installation({ status: 'installing' }), false)).toEqual({
      change: false,
      redeploy: false,
      update: false,
      remove: false,
    });
    expect(installationActions(installation(), false)).toEqual({
      change: true,
      redeploy: true,
      update: true,
      remove: true,
    });
    expect(installationActions(installation(), true)).toEqual({
      change: false,
      redeploy: false,
      update: false,
      remove: true,
    });
  });

  it('keeps the actions open while an operation only waits for its containers', () => {
    const settling = (kind: AppOperationKind, status = 'running') =>
      installation({ status: 'installing', pendingOperation: { id: 'op', kind, status, settling: true } });
    const open = { change: true, redeploy: true, update: false, remove: true };

    expect(installationActions(settling('install'), false)).toEqual(open);
    expect(installationActions(settling('redeploy', 'waiting'), false)).toEqual(open);
    expect(installationActions(settling('update'), false)).toEqual({ ...open, redeploy: false });
    expect(installationActions(settling('install'), true)).toEqual({ ...open, change: false, redeploy: false });
    expect(settlingText(settling('install'), 'redeploy')).toContain('ends the running attempt');
    expect(settlingText(settling('install'), 'remove')).toContain('ends the running attempt');
    expect(settlingText(settling('update'), 'change')).toContain('starts the update again');
    expect(
      settlingText(
        installation({ pendingOperation: { id: 'op', kind: 'install', status: 'running', settling: false } }),
        'change',
      ),
    ).toBeNull();
  });

  it('offers the shared network of a swarm', () => {
    expect(swarmHostOptions(swarmOverview())).toMatchObject({
      addresses: [],
      networks: [{ name: 'swarm-shared', driver: 'overlay' }],
      suggestedName: 'calm-otter',
    });
  });
});
