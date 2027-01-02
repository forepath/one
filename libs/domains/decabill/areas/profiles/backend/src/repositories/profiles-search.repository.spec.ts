import { ProfilesSearchRepository } from './profiles-search.repository';

describe('ProfilesSearchRepository', () => {
  it('fills the index with customers and employees', () => {
    const service = new ProfilesSearchRepository({} as never);

    expect(service.listSources().map(({ kind }) => kind.entityType)).toEqual([
      'customer-profiles',
      'employee-profiles',
    ]);
  });
});
