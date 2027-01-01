import '@angular/localize/init';

import type { ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';

import type { DecabillNotificationContext } from '../../notifications/decabill-notification.types';

import { refreshWebDefaults, usesWebAddress } from './app-install-form/app-install-form.utils';
import {
  appStoreErrorMessage,
  entryServerState,
  installationPlaceText,
  installationReason,
  openVolumesText,
  operationReason,
  settlingText,
  targetsText,
} from './application-store.labels';
import { appStoreNotificationPresenters } from './application-store.notifications';
import { appStoreQuickSearchKinds } from './application-store.quick-search';
import { installationActions, placeKey, placeOf, swarmTemplate, targetsOf } from './application-store.targets';
import { installation, template, withEntry } from './application-store.test-fixtures';
import type { AppOperationKind, AppStoreEntryProblem, AppTemplate, PortMode } from './application-store.types';

const port = (modes: PortMode[], fallback: PortMode): AppTemplate['ports'][number] => ({
  name: 'db',
  service: 'db',
  target: 5432,
  protocol: 'tcp',
  label: null,
  description: null,
  modes,
  default: fallback,
  hostPort: null,
  count: 1,
});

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
      const [result] = swarmTemplate(template({ ports: [port(modes, fallback)] })).ports;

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

  it('shows the state of the entry server', () => {
    const state = (value: 'ready' | 'pending' | 'problem', problem: AppStoreEntryProblem | null = null) =>
      entryServerState({ state: value, problem, error: null });

    expect(state('ready').tone).toBe('success');
    expect(state('pending').icon).toBe('hourglass-split');
    expect(state('problem', 'unreachable')).toMatchObject({ label: 'Unreachable', tone: 'danger' });
    expect(state('problem', 'drained')).toMatchObject({ label: 'takes no containers', tone: 'warning' });
    expect(
      appStoreErrorMessage({ error: { code: 'APP_STORE_SWARM_ENTRY_INVALID', problem: 'unreachable' } }),
    ).toContain('switched off or not connected');
  });

  it('notifications of swarms lead to the swarm and name it', () => {
    let staff = false;
    const presenters = appStoreNotificationPresenters({
      isStaff: () => staff,
      serviceLink: () => ({ commands: ['/subscriptions', 'sub-1', 'services', 'item-1'] }),
    } as unknown as DecabillNotificationContext);
    const event = (type: string, params: Record<string, string>) =>
      ({ id: 'e', type, severity: 'info', occurredAt: '', params, source: 'platform' }) as ServerNotificationEvent;
    const message = (type: string, params: Record<string, string>) => {
      const value = presenters[type].message;

      return typeof value === 'function' ? value(event(type, params), {} as never) : value;
    };
    const onServer = { subscriptionId: 'sub-1', itemId: 'item-1' };
    const types = ['installed', 'updated', 'uninstalled', 'failed', 'taken_down'].map(
      (name) => `app_installation.${name}`,
    );

    for (const type of types) {
      staff = false;
      expect(presenters[type].link?.(event(type, { swarmId: 'swarm-1' }))).toEqual({
        commands: ['/addons', 'swarms', 'swarm-1'],
        queryParams: { tab: 'applications' },
      });
      expect(message(type, { swarmId: 'swarm-1' })).not.toContain('service');
      expect(presenters[type].link?.(event(type, onServer))?.commands).toContain('services');
      staff = true;
      expect(presenters[type].link?.(event(type, { swarmId: 'swarm-1' }))?.commands.join('/')).toContain(
        'administration',
      );
    }

    expect(message('app_installation.failed', { swarmId: 'swarm-1' })).toContain('swarm');
    expect(message('app_installation.uninstalled', { swarmId: 'swarm-1' })).toContain('swarm');
    expect(message('app_installation.failed', onServer)).not.toContain('swarm');
  });

  it('keeps entered web addresses when the entry server is chosen', () => {
    const typed = { http: { web: { enabled: true, kind: 'custom' as const, fqdn: 'wiki.example.com' } } };
    const empty = { http: { web: { enabled: true, kind: 'custom' as const, fqdn: '' } } };

    refreshWebDefaults(template(), typed, withEntry());
    refreshWebDefaults(template(), empty, withEntry());
    expect(typed.http.web).toMatchObject({ kind: 'custom', fqdn: 'wiki.example.com' });
    expect(empty.http.web.kind).toBe('service');
    expect(usesWebAddress(template(), { http: { web: { enabled: false } } })).toBe(false);
  });

  it('explains errors of swarms', () => {
    const text = (error: unknown) => appStoreErrorMessage({ error });

    expect(text({ code: 'APP_STORE_SWARM_ENTRY_INVALID', problem: 'no_address', message: 'x' })).toContain(
      'without a public IPv4 address',
    );
    expect(
      text({
        code: 'APP_STORE_SWARM_ENTRY_NAMES',
        hostnames: [{ installationName: 'docs', fqdn: 'docs.example.com', reason: 'taken' }],
      }),
    ).toContain('docs.example.com (docs): taken');
    expect(text({ code: 'CONTAINER_SWARM_PORT_IN_USE', message: 'Port 80 is used' })).toBe('Port 80 is used');
    expect(text({ code: 'CONTAINER_SWARM_NOT_RUNNING', message: 'x' })).toContain('No manager');
  });

  it('translates reasons by code and falls back to the sentence of the API', () => {
    const names = (reasonCode?: string) =>
      appStoreErrorMessage({
        error: {
          code: 'APP_STORE_SWARM_ENTRY_NAMES',
          hostnames: [{ installationName: 'docs', fqdn: 'docs.example.com', reason: 'server text', reasonCode }],
        },
      });
    const row = (statusCode: unknown, statusMessage: string | null = 'server text') =>
      installationReason(installation({ statusCode: statusCode as never, statusMessage, containerCount: 3 }));

    expect(names('no_hostname')).toContain('the new server has no hostname');
    expect(names('new_code')).toContain('server text');
    expect(row('waiting_swarm')).toEqual({ text: 'Waits until the swarm runs.', detail: 'server text' });
    expect(row('services_missing', null)).toEqual({ text: 'Only 1 of 3 containers run.', detail: null });
    expect(row('new_code')).toEqual({ text: 'server text', detail: null });
    expect(row(undefined)).toEqual({ text: 'server text', detail: null });
    expect(row(null, null)).toBeNull();
    expect(operationReason({ error: null, errorCode: 'replaced' })?.text).toContain('newer change');
  });

  it('opens the swarm or the service from the quick search', () => {
    const { link } = appStoreQuickSearchKinds()['application-store.installation'];
    const record = {
      type: 'application-store.installation',
      area: 'customer',
      id: 'inst-1',
      title: 'docs',
      subtitle: 'wiki',
      number: null,
      parentId: null,
      itemId: null,
      swarmId: 'swarm-1',
      section: null,
    } as Parameters<typeof link>[0];

    expect(link(record)).toEqual({
      commands: ['/addons', 'swarms', 'swarm-1'],
      queryParams: { tab: 'applications' },
    });
    expect(link({ ...record, swarmId: null, parentId: 'sub-1', itemId: 'item-1' }).commands).toEqual([
      '/subscriptions',
      'sub-1',
      'services',
      'item-1',
      'application-store',
    ]);
  });

  it('names the servers that could not be searched for earlier data', () => {
    const text = (uncheckedServers: string[]) =>
      installationReason(
        installation({
          statusCode: 'waiting_volumes',
          statusMessage: null,
          swarm: { id: 's', name: null, stackId: null, openVolumes: 1, uncheckedServers },
        }),
      )?.text;

    expect(text(['web-2', 'web-3'])).toContain('web-2, web-3 could not be searched');
    expect(text([])).toBe('Waits for your decision about a volume.');
  });

  it('counts open volumes', () => {
    const open = (openVolumes: number) =>
      openVolumesText({ swarm: { id: 's', name: null, stackId: null, openVolumes, uncheckedServers: [] } });

    expect(open(0)).toBeNull();
    expect(open(1)).toBe('Decide about a volume');
    expect(open(3)).toContain('3');
  });
});
