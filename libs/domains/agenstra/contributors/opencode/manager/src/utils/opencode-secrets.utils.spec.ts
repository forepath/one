import { parseSecrets } from './opencode-secrets.utils';

describe('parseSecrets', () => {
  it('reads texts only', () => {
    expect(parseSecrets('{"A":"x","B":1,"C":null}')).toEqual({ A: 'x' });
  });

  it('treats everything broken as no secrets', () => {
    expect([null, undefined, '', 'no json', '[]', '"a"'].map(parseSecrets)).toEqual(Array(6).fill({}));
  });
});
