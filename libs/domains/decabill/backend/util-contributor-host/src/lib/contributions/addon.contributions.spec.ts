import { contributorApi } from '@forepath/shared/shared/util-contributor-contract';

import { addon, listServiceRelations, onSameService } from './addon.contributions';

describe('addon', () => {
  it('needs a name and the key of its contributor', () => {
    const problemOf = (module: object) => addon.validate?.(module as never, { key: 'backups' } as never);

    expect(problemOf({ key: 'backups' })).toBe('the add-on has no name');
    expect(problemOf({ key: 'other', displayName: 'Other' })).toBe('its key is "other" and not "backups"');
    expect(problemOf({ key: 'backups', displayName: 'Backups' })).toBeNull();
  });
});

describe('onSameService', () => {
  it('names the other add-on and the version of its interface', () => {
    expect(onSameService('dns-manager')).toEqual({ key: 'dns-manager', condition: 'same-service' });
    expect(onSameService(contributorApi('dns-manager', 2))).toEqual({
      key: 'dns-manager',
      version: 2,
      condition: 'same-service',
    });
  });

  it('becomes part of the add-on, other relations do not', () => {
    expect(
      listServiceRelations({
        requires: [onSameService('network-manager'), 'stripe'],
        optional: [onSameService('dns')],
      }),
    ).toEqual({ requiredModules: [{ moduleKey: 'network-manager' }], optionalModules: [{ moduleKey: 'dns' }] });
    expect(listServiceRelations({})).toEqual({});
  });
});
