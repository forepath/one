import { orderRegistrations, type RelatedRegistration } from './relations';
import { contributorApi } from './tokens';

const contributor = (key: string, more: Partial<RelatedRegistration> = {}): RelatedRegistration => ({
  key,
  kind: 'contributor',
  ...more,
});
const keys = (registrations: RelatedRegistration[]): string[] => registrations.map(({ key }) => key);

describe('orderRegistrations', () => {
  it('starts what others need first and keeps the order otherwise', () => {
    const { ordered, problems } = orderRegistrations([
      contributor('store', { requires: ['containers'], optional: ['dns'] }),
      contributor('alerts'),
      contributor('dns'),
      contributor('containers'),
    ]);

    expect(keys(ordered)).toEqual(['containers', 'dns', 'store', 'alerts']);
    expect(problems).toEqual([]);
  });

  it('leaves out what misses something, and everybody who needs that', () => {
    const { ordered, problems } = orderRegistrations([
      contributor('backups', { requires: ['containers'] }),
      contributor('containers', { requires: ['network'] }),
      contributor('updates', { optional: ['network'] }),
    ]);

    expect(keys(ordered)).toEqual(['updates']);
    expect(problems).toEqual([
      { key: 'containers', message: 'needs "network", which is missing' },
      { key: 'backups', message: 'needs "containers", which is missing' },
    ]);
  });

  it('compares the version of an interface', () => {
    const dns = contributor('dns', { provides: [{ token: contributorApi('dns', 2) }] });

    expect(
      orderRegistrations([dns, contributor('domains', { requires: [contributorApi('dns', 2)] })]).problems,
    ).toEqual([]);
    expect(orderRegistrations([dns, contributor('domains', { optional: [contributorApi('dns')] })]).problems).toEqual([
      { key: 'domains', message: 'needs version 1 of "dns", which offers 2' },
    ]);
    expect(
      orderRegistrations([contributor('dns'), contributor('domains', { requires: [contributorApi('dns')] })]).problems,
    ).toEqual([{ key: 'domains', message: 'needs version 1 of "dns", which offers no interface' }]);
  });

  it('names a circle, also through a third one', () => {
    const { ordered, problems } = orderRegistrations([
      contributor('a', { requires: ['b'] }),
      contributor('b', { requires: ['c'] }),
      contributor('c', { requires: ['a'] }),
      contributor('d'),
    ]);

    expect(keys(ordered)).toEqual(['d']);
    expect(problems[0]).toEqual({ key: 'a', message: 'is part of a circle: a → b → c → a' });
  });

  it('lets two know each other as long as one can do without', () => {
    const { ordered, problems } = orderRegistrations([
      contributor('containers', { optional: ['interconnect'] }),
      contributor('interconnect', { requires: ['containers'] }),
    ]);

    expect(keys(ordered)).toEqual(['containers', 'interconnect']);
    expect(problems).toEqual([]);
  });

  it('ignores a second registration with the same key', () => {
    const first = contributor('dns');
    const { ordered, problems } = orderRegistrations([first, contributor('dns')]);

    expect(ordered).toEqual([first]);
    expect(problems[0].message).toContain('registered twice');
  });
});
