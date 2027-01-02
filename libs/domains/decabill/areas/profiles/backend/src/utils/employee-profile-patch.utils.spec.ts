import { listChangedFields, toEmployeeProfilePatch } from './employee-profile-patch.utils';

describe('changes of an employee', () => {
  it('only take the fields that can be edited, and an empty text clears one', () => {
    const request = { firstName: ' Ada ', country: 'de', language: 'de', phone: ' ', userId: 'u2', tenantId: 'x' };

    expect(toEmployeeProfilePatch(request as never)).toEqual({
      firstName: 'Ada',
      country: 'DE',
      language: 'de',
      phone: null,
    });
  });

  it('name what gets another value', () => {
    const stored = { firstName: 'Ada', city: 'Berlin' } as never;

    expect(listChangedFields({ firstName: 'Ada', city: 'Bonn', phone: null }, stored)).toEqual(['city']);
  });
});
