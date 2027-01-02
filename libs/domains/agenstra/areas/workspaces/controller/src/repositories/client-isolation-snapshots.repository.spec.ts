import { IsolationServicesFixture } from '../testing/isolation-services.testing';

describe('ClientIsolationSnapshotsRepository', () => {
  const observation = { revision: 'new' } as never;
  let fixture: IsolationServicesFixture;

  beforeEach(() => {
    fixture = new IsolationServicesFixture();
  });

  it('inserts the first observation unless somebody else was faster', async () => {
    await expect(fixture.repository.replace('w1', null, observation)).resolves.toBe(true);
    expect(fixture.queryBuilder.values).toHaveBeenCalledWith({ clientId: 'w1', revision: 'new' });
    expect(fixture.queryBuilder.orIgnore).toHaveBeenCalled();

    fixture.writeSucceeds = false;
    await expect(fixture.repository.replace('w1', null, observation)).resolves.toBe(false);
  });

  it.each([
    ['old', 'client_id = :clientId AND revision = :revision'],
    [null, 'client_id = :clientId AND revision IS NULL'],
  ])('only replaces the revision %s that it has seen', async (revision, condition) => {
    await expect(fixture.repository.replace('w1', { revision }, observation)).resolves.toBe(true);
    expect(fixture.queryBuilder.where).toHaveBeenCalledWith(condition, { clientId: 'w1', revision });

    fixture.writeSucceeds = false;
    await expect(fixture.repository.replace('w1', { revision }, observation)).resolves.toBe(false);
  });

  it('records a check without touching what was observed', async () => {
    const at = new Date('2026-01-01');

    await fixture.repository.recordCheck('w1', at);

    expect(fixture.queryBuilder.values).toHaveBeenCalledWith({ clientId: 'w1', checkedAt: at });
    expect(fixture.queryBuilder.orUpdate).toHaveBeenCalledWith(['checked_at'], ['client_id']);
  });
});
