import type { AppTemplate } from '../application-store.types';

import {
  addressOptionsFor,
  bindingProblems,
  defaultBindings,
  enteredValues,
  missingRequiredFields,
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
});
