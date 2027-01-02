import { render, setup } from '../../testing/application-store-views.testing';
import {
  installation,
  template,
  templatePort,
  withEntry,
  SERVER_OVERVIEW,
} from '../../testing/application-store.testing';
import type { AppBindingsRequest } from '../../types/application-store.types';

import { AppInstallAccessComponent } from './app-install-access.component';

describe('AppInstallAccessComponent', () => {
  beforeEach(() => setup());

  const grant = { id: 'grant-1', root: 'example.org', zoneKind: 'customer' as const, zoneStatus: 'pending' };
  const hostOptions = {
    addresses: [
      { address: '10.0.0.2', family: 'ipv4', interface: 'ens10', kind: 'private' },
      { address: '192.0.2.1', family: 'ipv4', interface: 'eth0', kind: 'public' },
    ],
    networks: [{ name: 'shared', driver: 'bridge', scope: 'local', internal: true, project: 'site' }],
    resources: null,
    suggestedName: '',
  };
  const view = (inputs: Record<string, unknown> = {}) =>
    render(AppInstallAccessComponent, {
      template: template(),
      overview: { ...SERVER_OVERVIEW, dnsGrants: [grant] },
      hostOptions,
      bindings: {},
      ...inputs,
    });

  it('shows the web address that the choices lead to', () => {
    const bindings: AppBindingsRequest = { http: { web: { enabled: true, kind: 'service' } } };
    const { page } = view({ bindings });
    const web = bindings.http!['web'];

    expect(page.preview('web')).toBe('web-1.example.com');
    Object.assign(web, { kind: 'dns', grantId: 'grant-1', recordName: 'wiki' });
    expect(page.preview('web')).toBe('wiki.example.org');
    web.recordName = '@';
    expect(page.preview('web')).toBe('example.org');
    Object.assign(web, { kind: 'custom', fqdn: 'wiki.example.net' });
    expect(page.preview('web')).toBe('wiki.example.net');
    expect(page.grantLabel(grant)).toBe('example.org (own domain, not delegated yet)');
  });

  it('offers the hostname of the service only while it is free', () => {
    const taken = { ...SERVER_OVERVIEW, serviceHostnameUsedBy: 'docs' };

    expect(view().page.serviceHostnameFree()).toBe(true);
    expect(view({ overview: taken }).page.serviceHostnameFree()).toBe(false);
    expect(view({ overview: taken, installation: installation() }).page.serviceHostnameFree()).toBe(true);
  });

  it('lists addresses a port may use, and keeps a chosen one that is gone', () => {
    const port = templatePort({ modes: ['private', 'address'] });
    const bindings = { ports: { db: { mode: 'address', address: '10.0.0.9' } } };
    const { page } = view({ template: template({ ports: [port] }), bindings });

    expect(page.addressOptions(port)).toEqual([
      { value: '10.0.0.9', label: '10.0.0.9 (not found on the server)' },
      { value: '10.0.0.2', label: '10.0.0.2 (ens10, private)' },
    ]);
  });

  it('lists networks, and keeps a chosen one that is gone', () => {
    const bindings: AppBindingsRequest = { networks: ['old'] };
    const { page } = view({ template: template({ attachNetworks: true }), bindings });

    expect(page.networkItems()).toEqual([
      { id: 'old', label: 'old', hint: 'Not found on the server' },
      { id: 'shared', label: 'shared', hint: 'Project: site, internal', code: 'bridge, local' },
    ]);
    page.setNetworks(Array.from({ length: 9 }, (_, index) => `net-${index}`));
    expect(bindings.networks).toHaveLength(8);
  });

  it('offers other applications of the same kind', () => {
    const other = installation({ id: 'inst-2', app: 'postgres', name: 'db' });
    const overview = { ...SERVER_OVERVIEW, installations: [installation(), other] };

    expect(view({ overview }).page.candidates('postgres')).toEqual([{ id: 'inst-2', label: 'db (1.0.0)' }]);
    expect(view({ overview, installation: other }).page.candidates('postgres')).toEqual([]);
  });

  it('speaks of the entry server in a swarm', () => {
    const { page } = view({ swarm: true, entryServer: withEntry().webEntry.servers[0] });

    expect(page.t.customHostnameHint).toContain('192.0.2.1 (entry server)');
    expect(page.t.hostPort).toBe('Port on the servers');
    expect(page.portModes().public).toContain('every server of the swarm');
  });
});
