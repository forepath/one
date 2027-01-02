import { addressLineOf, personNameOf, toDocumentText } from './document-values.utils';

describe('values of documents', () => {
  it('leave out what is empty', () => {
    expect([null, undefined, '', '  '].map(toDocumentText)).toEqual(Array(4).fill(undefined));
    expect([' a ', 0, 12.5].map(toDocumentText)).toEqual(['a', '0', '12.5']);
  });

  it('put names together', () => {
    expect(personNameOf({ firstName: 'Ada', lastName: ' ' })).toBe('Ada');
    expect(personNameOf({ firstName: 'Ada', lastName: 'Lovelace' })).toBe('Ada Lovelace');
    expect(personNameOf({})).toBeUndefined();
    expect(personNameOf(null)).toBeUndefined();
  });

  it('write addresses in one line', () => {
    const name = (code: string) => `<${code}>`;

    expect(
      addressLineOf(
        { addressLine1: 'Main 1', addressLine2: '', postalCode: '10115', city: 'Berlin', country: 'DE' },
        name,
      ),
    ).toBe('Main 1, 10115 Berlin, <DE>');
    expect(addressLineOf({ city: 'Berlin' }, name)).toBe('Berlin');
    expect(addressLineOf({}, name)).toBe('');
  });
});
