import { withVersion } from './entry-version';

describe('withVersion', () => {
  it('sends the version that the person has seen', () => {
    expect(withVersion('v1')).toEqual({ headers: { 'X-Entry-Version': 'v1' } });
  });
});
