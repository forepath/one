import type { BindingsDraft } from '../types/app-store-planning.types';

import { addDependencies, addLimits, addNetworks, checkModules, swarmPortModes } from './app-store-bindings.utils';

const draft = (more: object = {}): BindingsDraft =>
  ({
    manifest: { dependencies: [], networks: { attachExternal: true }, requires: { modules: [] } },
    request: {},
    composeYaml: 'services:\n  web:\n    image: a\n',
    others: [],
    modules: { dnsManager: false, networkManager: false, interconnect: false },
    host: async () => ({ addresses: null, networks: [{ name: 'shared' }], resources: null }),
    bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
    issues: [],
    ...more,
  }) as never;
const keysOf = ({ issues }: BindingsDraft) => issues.map(({ key }) => key);

describe('swarmPortModes', () => {
  it('knows only all servers or none', () => {
    expect(swarmPortModes(['localhost', 'public', 'address'])).toEqual(['private', 'public']);
    expect(swarmPortModes(['localhost'])).toEqual(['private']);
  });
});

describe('addDependencies', () => {
  const manifest = {
    dependencies: [{ name: 'db', app: 'postgres', version: '>=16.0.0', default: 'bundled', bundled: {} }],
  };
  const other = { id: 'pg', app: 'postgres', version: '17.0.0', status: 'running' };
  const chosen = { dependencies: { db: { mode: 'app', installationId: 'pg' } } };

  it('takes the bundled service unless another one is chosen', () => {
    const bundled = draft({ manifest });
    const shared = draft({ manifest, request: chosen, others: [other] });

    addDependencies(bundled);
    addDependencies(shared);

    expect(bundled.bindings.dependencies).toEqual({ db: { mode: 'bundled' } });
    expect(shared.bindings.dependencies).toEqual({ db: { mode: 'app', installationId: 'pg' } });
  });

  it.each([{ status: 'failed' }, { version: '15.0.0' }, { app: 'mysql' }])('refuses another one with %j', (wrong) => {
    const refused = draft({ manifest, request: chosen, others: [{ ...other, ...wrong }] });

    addDependencies(refused);
    expect(keysOf(refused)).toEqual(['dependencies.db']);
  });
});

describe('addNetworks', () => {
  it('joins only networks of the place', async () => {
    const known = draft({ request: { networks: ['shared', 'shared'] } });
    const unknown = draft({ request: { networks: ['other'] } });
    const unread = draft({ request: { networks: ['shared'] }, host: async () => ({ networks: null }) });

    await addNetworks(known);
    await addNetworks(unknown);
    await addNetworks(unread);

    expect(known.bindings.networks).toEqual(['shared']);
    expect(keysOf(unknown)).toEqual(['networks']);
    expect(unread.issues[0]?.message).toContain('could not be read');
  });

  it('does not ask the server for networks it has joined already', async () => {
    const host = jest.fn();
    const kept = draft({ current: { bindings: { networks: ['gone'] } }, host });

    await addNetworks(kept);
    expect(kept.bindings.networks).toEqual(['gone']);
    expect(host).not.toHaveBeenCalled();
  });
});

describe('addLimits', () => {
  it('leaves installations without limits as they are', () => {
    const fresh = draft();
    const old = draft({ current: { bindings: {} } });
    const limits = { web: { cpus: 1, memoryBytes: null, pids: null } };
    const kept = draft({ current: { bindings: { limits } } });

    [fresh, old, kept].forEach((each) => addLimits(each));

    expect(fresh.bindings.limits).toEqual({});
    expect(old.bindings).not.toHaveProperty('limits');
    expect(kept.bindings.limits).toBe(limits);
  });

  it('refuses limits nothing can run with', () => {
    const refused = draft({ request: { limits: { web: { cpus: -1 } } } });

    addLimits(refused);
    expect(keysOf(refused)).toEqual(['limits.web']);
  });
});

describe('checkModules', () => {
  it('names every add-on that is missing', () => {
    const manifest = { requires: { modules: ['dns-manager', 'network-manager', 'interconnect'] } };
    const missing = draft({ manifest });
    const complete = draft({ manifest, modules: { dnsManager: true, networkManager: true, interconnect: true } });

    checkModules(missing);
    checkModules(complete);

    expect(missing.issues).toHaveLength(3);
    expect(complete.issues).toEqual([]);
  });
});
