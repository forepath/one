import { isDocumentId } from './document-id.utils';

describe('isDocumentId', () => {
  it('accepts the short and the long form in upper and lower case', () => {
    expect(['abcdef1', ' ABCDEF1 ', 'a'.repeat(40)].every(isDocumentId)).toBe(true);
  });

  it('rejects everything else', () => {
    expect(['', 'abcdef', 'abcdefg', 'a'.repeat(39)].some(isDocumentId)).toBe(false);
  });
});
