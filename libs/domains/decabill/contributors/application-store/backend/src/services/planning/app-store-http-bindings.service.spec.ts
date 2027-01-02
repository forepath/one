import type { BindingsDraft } from '../../types/app-store-planning.types';

import { AppStoreHttpBindingsService } from './app-store-http-bindings.service';

describe('AppStoreHttpBindingsService', () => {
  const setup = (serviceFqdn: string | null = 'web.example.net') => {
    const access = { serviceFqdn: jest.fn(async () => serviceFqdn) };
    const leases = { randomHostnamesAvailable: jest.fn(async () => true) };
    const dns = {
      overview: jest.fn(async () => ({
        grants: [
          { id: 'g1', root: 'example.com', writable: true },
          { id: 'g2', root: 'example.org', writable: false },
        ],
      })),
    };

    return { dns, leases, http: new AppStoreHttpBindingsService(access as never, leases as never, dns as never) };
  };
  const draft = (more: object = {}): BindingsDraft =>
    ({
      manifest: { http: [{ name: 'web', hostname: 'optional' }] },
      request: {},
      service: { subscription: { id: 'sub' }, item: { id: 'item' }, modules: { dnsManager: true } },
      actor: {},
      webOthers: [],
      bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
      issues: [],
      ...more,
    }) as never;
  const wants = (web: object) => ({ request: { http: { web: { enabled: true, ...web } } } });
  const other = (kind: string, fqdn: string) => ({ bindings: { http: { web: { enabled: true, kind, fqdn } } } });

  it('takes the name of the service, and another kind once it is used', async () => {
    const first = draft();
    const second = draft({ webOthers: [other('service', 'web.example.net')], leaseFor: 'app' });

    await expect(setup().http.addEndpoints(first)).resolves.toEqual([]);
    await expect(setup().http.addEndpoints(second)).resolves.toEqual(['web']);

    expect(first.bindings.http['web']).toEqual({ enabled: true, kind: 'service', fqdn: 'web.example.net' });
    expect(second.bindings.http['web']).toMatchObject({ kind: 'random', fqdn: '' });
  });

  it('puts records into writable domains only', async () => {
    const good = draft(wants({ kind: 'dns', grantId: 'g1', recordName: ' Shop ' }));
    const root = draft(wants({ kind: 'dns', grantId: 'g1' }));
    const closed = draft(wants({ kind: 'dns', grantId: 'g2', recordName: 'shop' }));
    const { http } = setup();

    for (const each of [good, root, closed]) await http.addEndpoints(each);

    expect(good.bindings.http['web']).toMatchObject({ fqdn: 'shop.example.com', recordName: 'shop', grantId: 'g1' });
    expect(root.bindings.http['web']).toMatchObject({ fqdn: 'example.com', recordName: '@' });
    expect(closed.issues[0]?.message).toContain('choose a writable domain');
  });

  it('checks own names, and that nobody else uses them', async () => {
    const good = draft(wants({ kind: 'custom', fqdn: 'App.Example.com.' }));
    const wrong = draft(wants({ kind: 'custom', fqdn: 'not a name' }));
    const taken = draft({
      ...wants({ kind: 'custom', fqdn: 'app.example.com' }),
      webOthers: [other('custom', 'app.example.com')],
    });
    const { http } = setup();

    for (const each of [good, wrong, taken]) await http.addEndpoints(each);

    expect(good.bindings.http['web']?.fqdn).toBe('app.example.com');
    expect(wrong.issues[0]?.message).toContain('enter a hostname');
    expect(taken.issues[0]?.message).toBe('app.example.com is already used on this service');
  });

  it('leases nothing for a preview, and keeps an address that is leased already', async () => {
    const preview = draft(wants({ kind: 'random' }));
    const kept = draft({
      ...wants({ kind: 'random' }),
      leaseFor: 'app',
      current: { bindings: { http: { web: { enabled: true, kind: 'random', fqdn: 'a.example.net' } } } },
    });
    const { http } = setup();

    await expect(http.addEndpoints(preview)).resolves.toEqual([]);
    await expect(http.addEndpoints(kept)).resolves.toEqual([]);

    expect(preview.issues).toHaveLength(1);
    expect(kept.bindings.http['web']?.fqdn).toBe('a.example.net');
  });

  it('needs an entry server for the addresses of a swarm', async () => {
    const optional = draft({ service: null });
    const required = draft({ service: null, manifest: { http: [{ name: 'web', hostname: 'required' }] } });

    await setup().http.addEndpoints(optional);
    expect(optional.bindings.http['web']).toEqual({ enabled: false, kind: 'custom', fqdn: '' });
    await expect(setup().http.addEndpoints(required)).rejects.toMatchObject({ status: 409 });
  });

  it('does not let a required address be switched off', async () => {
    const off = draft({
      manifest: { http: [{ name: 'web', hostname: 'required' }] },
      request: { http: { web: { enabled: false } } },
    });

    await setup().http.addEndpoints(off);
    expect(off.issues).toEqual([{ key: 'http.web', message: 'this application needs a hostname' }]);
  });
});
