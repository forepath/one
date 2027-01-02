import { template as applicationTemplate, withEntry } from '../testing/application-store.testing';
import type { AppTemplate } from '../types/application-store.types';

import {
  activeLimitRows,
  addressOptionsFor,
  bindingProblems,
  cleanBindings,
  defaultBindings,
  enteredValues,
  hostWithout,
  limitRowsOf,
  limitRowsValid,
  limitsRequest,
  missingRequiredFields,
  refreshWebDefaults,
  usesWebAddress,
  visibleEnvFields,
} from './app-install-form.utils';

const field = (key: string, extra: Partial<AppTemplate['env'][number]> = {}): AppTemplate['env'][number] => ({
  key,
  label: null,
  description: null,
  type: 'string',
  options: [],
  required: false,
  secret: false,
  editable: 'always',
  generated: false,
  defaultValue: null,
  derived: false,
  pattern: null,
  minLength: null,
  maxLength: null,
  when: null,
  ...extra,
});
const template = {
  env: [
    field('ADMIN_EMAIL', { required: true }),
    field('PASSWORD', { generated: true, editable: 'advanced', required: true, secret: true }),
    field('URL', { editable: 'never', derived: true }),
    field('MODE', { type: 'enum', defaultValue: 'small' }),
    field('LARGE_ONLY', { required: true, when: { key: 'MODE', equals: 'large' } }),
  ],
  ports: [
    {
      name: 'api',
      service: 'web',
      target: 8080,
      protocol: 'tcp',
      label: null,
      description: null,
      modes: ['private', 'public'],
      default: 'private',
      hostPort: 18080,
    },
  ],
  http: [{ name: 'web', service: 'web', port: 8080, label: null, hostname: 'required' }],
  dependencies: [{ name: 'db', app: 'postgres', version: null, label: null, bundled: true, default: 'bundled' }],
} as unknown as AppTemplate;

describe('install form utils', () => {
  it('splits store and advanced fields and follows conditions', () => {
    expect(visibleEnvFields(template, {}).store.map((entry) => entry.key)).toEqual(['ADMIN_EMAIL', 'MODE']);
    expect(visibleEnvFields(template, {}).advanced.map((entry) => entry.key)).toEqual(['PASSWORD']);
    expect(visibleEnvFields(template, { MODE: 'large' }).store.map((entry) => entry.key)).toContain('LARGE_ONLY');
  });

  it('requires entered values but never generated ones', () => {
    expect(missingRequiredFields(template, {})).toEqual(['ADMIN_EMAIL']);
    expect(missingRequiredFields(template, { ADMIN_EMAIL: 'a@b.de', MODE: 'large' })).toEqual(['LARGE_ONLY']);
  });

  it('defaults to the free service hostname, else a DNS grant, else a custom name', () => {
    const overview = (serviceHostnameUsedBy: string | null, dnsGrants: Array<{ id: string; root: string }>) =>
      ({ serviceFqdn: 'abc.spirde.com', serviceHostnameUsedBy, dnsGrants, installations: [] }) as never;

    expect(defaultBindings(template, overview(null, [])).http?.['web']?.kind).toBe('service');
    expect(defaultBindings(template, overview('blog', [{ id: 'g', root: 'x.y' }])).http?.['web']).toEqual(
      expect.objectContaining({ kind: 'dns', grantId: 'g' }),
    );
    expect(defaultBindings(template, overview('blog', [])).http?.['web']?.kind).toBe('custom');
    expect(
      defaultBindings(template, {
        ...(overview('blog', [{ id: 'g', root: 'x.y' }]) as object),
        randomHostnames: true,
      } as never).http?.['web']?.kind,
    ).toBe('random');
    expect(defaultBindings(template, null).ports?.['api']).toEqual({ mode: 'private', hostPort: 18080, address: '' });
  });

  it('offers public addresses only for ports the template also offers publicly', () => {
    const addresses = [
      { address: '10.0.0.2', family: 'ipv4' as const, interface: 'ens10', kind: 'private' as const },
      { address: '10.200.0.1', family: 'ipv4' as const, interface: 'dic-0a1b2c3d', kind: 'interconnect' as const },
      { address: '203.0.113.7', family: 'ipv4' as const, interface: 'eth0', kind: 'public' as const },
    ];

    expect(addressOptionsFor({ modes: ['private', 'address'] }, addresses).map((entry) => entry.address)).toEqual([
      '10.0.0.2',
      '10.200.0.1',
    ]);
    expect(addressOptionsFor({ modes: ['public', 'address'] }, addresses)).toHaveLength(3);
    expect(addressOptionsFor({ modes: ['address'] }, null)).toEqual([]);
  });

  it('reports incomplete access choices and keeps only changed values', () => {
    expect(bindingProblems(template, { http: { web: { enabled: true, kind: 'custom', fqdn: '' } } })).toEqual(['web']);
    expect(bindingProblems(template, { dependencies: { db: { mode: 'app' } } })).toEqual(['db']);
    expect(enteredValues({ A: 'x', B: '', C: '••••••••', D: 'same' }, { D: 'same' })).toEqual({ A: 'x' });
  });

  it('keeps entered web addresses when the entry server is chosen', () => {
    const typed = { http: { web: { enabled: true, kind: 'custom' as const, fqdn: 'wiki.example.com' } } };
    const empty = { http: { web: { enabled: true, kind: 'custom' as const, fqdn: '' } } };

    refreshWebDefaults(applicationTemplate(), typed, withEntry());
    refreshWebDefaults(applicationTemplate(), empty, withEntry());
    expect(typed.http.web).toMatchObject({ kind: 'custom', fqdn: 'wiki.example.com' });
    expect(empty.http.web.kind).toBe('service');
    expect(usesWebAddress(applicationTemplate(), { http: { web: { enabled: false } } })).toBe(false);
  });

  it('sends only what applies to the chosen kinds', () => {
    const request = cleanBindings(
      template,
      {
        http: {
          web: { enabled: true, kind: 'random', fqdn: 'old.example.com', grantId: 'g' },
          docs: { enabled: false, kind: 'dns', grantId: 'g' },
          blog: { enabled: true, kind: 'dns', grantId: 'g' },
        },
        ports: {
          api: { mode: 'private', hostPort: 1, address: '10.0.0.2' },
          db: { mode: 'address', hostPort: 5432, address: '10.0.0.2' },
        },
      },
      [],
    );

    expect(request).toEqual({
      http: {
        web: { enabled: true, kind: 'random' },
        docs: { enabled: false },
        blog: { enabled: true, kind: 'dns', grantId: 'g', recordName: '' },
      },
      ports: { api: { mode: 'private' }, db: { mode: 'address', hostPort: 5432, address: '10.0.0.2' } },
      dependencies: {},
      networks: [],
    });
  });

  describe('resource limits', () => {
    const MIB = 1024 ** 2;
    const limited = {
      dependencies: [{ name: 'db', bundledServices: ['postgres'] }],
      limits: [
        { service: 'web', cpus: null, memoryBytes: 512 * MIB, pids: null },
        { service: 'postgres', cpus: null, memoryBytes: 256 * MIB, pids: null },
      ],
    } as unknown as AppTemplate;
    const installed = (limits?: object) => ({ bindings: { limits } }) as never;

    it('starts with the suggestions and sends them for a new installation', () => {
      const rows = limitRowsOf(limited);

      expect(rows.map(({ name, memory }) => [name, memory])).toEqual([
        ['web', '512'],
        ['postgres', '256'],
      ]);
      expect(limitsRequest(limited, rows)?.['web']).toEqual({ cpus: null, memoryBytes: 512 * MIB, pids: null });
      rows[0].memory = '';
      expect(limitsRequest(limited, rows)?.['web']?.memoryBytes).toBeNull();
      rows[0].memory = '1';
      expect(limitRowsValid(rows)).toBe(false);
      // Templates (or an API) without suggestions: nothing to send.
      expect(limitsRequest({}, limitRowsOf({}))).toBeUndefined();
    });

    it('keeps an application without limits as it is until some are set', () => {
      const rows = limitRowsOf(limited, installed());

      expect(rows.map(({ memory }) => memory)).toEqual(['', '']);
      expect(limitsRequest(limited, rows, installed())).toBeUndefined();
      rows[0].memory = '1024';
      expect(limitsRequest(limited, rows, installed())?.['web']?.memoryBytes).toBe(1024 * MIB);
    });

    it('shows own changes over the suggestions and sends only edits', () => {
      const own = installed({ web: { cpus: 1, memoryBytes: null, pids: null } });
      const rows = limitRowsOf(limited, own);

      expect(rows.map(({ cpus, memory }) => [cpus, memory])).toEqual([
        ['1', ''],
        ['', '256'],
      ]);
      expect(limitsRequest(limited, rows, own)).toBeUndefined();
    });

    it('leaves out the services of a dependency that is not bundled', () => {
      const rows = limitRowsOf(limited);

      expect(activeLimitRows(limited, { dependencies: { db: { mode: 'app' } } }, rows)).toHaveLength(1);
      expect(activeLimitRows(limited, { dependencies: { db: { mode: 'bundled' } } }, rows)).toHaveLength(2);
    });

    it('does not count the changed installation twice', () => {
      const options = {
        addresses: null,
        networks: null,
        suggestedName: '',
        resources: { cpus: 2, memoryBytes: 4096 * MIB, limitedMemoryBytes: 1000 * MIB },
      };

      expect(hostWithout(options, limited, null)?.limitedMemoryBytes).toBe(1000 * MIB);
      expect(hostWithout(options, limited, installed({}))?.limitedMemoryBytes).toBe(232 * MIB);
      expect(hostWithout(options, limited, installed())?.limitedMemoryBytes).toBe(1000 * MIB);
      expect(hostWithout({ ...options, resources: null }, limited, null)).toBeNull();
    });
  });
});
