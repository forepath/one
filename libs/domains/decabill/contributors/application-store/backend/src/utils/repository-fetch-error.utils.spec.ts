import { RepositoryFetchError } from './repository-fetch-error.utils';

describe('RepositoryFetchError', () => {
  it('carries a text for the staff', () => {
    expect(new RepositoryFetchError('no branch')).toMatchObject({ name: 'RepositoryFetchError', message: 'no branch' });
  });
});
