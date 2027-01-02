import { createManagedDomain } from '../testing/managed-domain.testing';

const OWN = { userId: 'u1' };

describe('DomainsService', () => {
  it('never opens a domain of somebody else', async () => {
    await expect(createManagedDomain().overview.get({ userId: 'u2' }, 'd1')).rejects.toBeDefined();
    await expect(createManagedDomain().changes.setLock({ userId: 'u2' }, 'd1', false)).rejects.toBeDefined();
  });

  it('is visible with domains, contacts or something to order', async () => {
    const t = createManagedDomain();

    await expect(t.overview.isVisible('u1')).resolves.toBe(true);
    t.domains.count.mockResolvedValue(0);
    await expect(t.overview.isVisible('u1')).resolves.toBe(false);
    t.contactRows.count.mockResolvedValueOnce(1);
    await expect(t.overview.isVisible('u1')).resolves.toBe(true);
    t.tlds.domainPlans.mockResolvedValueOnce([{}]);
    await expect(t.overview.isVisible()).resolves.toBe(true);
  });

  it('shows the owners to staff only', async () => {
    const t = createManagedDomain();

    expect((await t.overview.list({ asAdmin: true }, { limit: 10 })).items[0].ownerEmail).toBe('ada@example.com');
    expect(t.domains.list).toHaveBeenLastCalledWith({ limit: 10, userId: undefined });
    expect((await t.overview.list(OWN, {})).items[0]).not.toHaveProperty('ownerEmail');
    expect(t.domains.list).toHaveBeenLastCalledWith({ userId: 'u1' });
  });

  it('finds the domain of a service only for its owner and staff', async () => {
    const { overview } = createManagedDomain();

    await expect(overview.getOfSubscription(OWN, 's1')).resolves.toMatchObject({ id: 'd1' });
    await expect(overview.getOfSubscription({ asAdmin: true }, 's1')).resolves.toMatchObject({ id: 'd1' });
    await expect(overview.getOfSubscription({ userId: 'u2' }, 's1')).rejects.toMatchObject({ status: 404 });
    await expect(overview.getOfSubscription(OWN, 's2')).rejects.toMatchObject({ status: 404 });
  });

  it('hides trouble with the operator account in the history', async () => {
    const t = createManagedDomain();
    const at = new Date('2027-01-02T00:00:00Z');

    t.operations.listByDomain.mockResolvedValue([
      {
        id: 'o1',
        kind: 'renew',
        status: 'failed',
        errorCode: 'insufficient_balance',
        attempts: 1,
        createdAt: at,
        updatedAt: at,
      },
    ]);

    expect((await t.overview.listOperations(OWN, 'd1'))[0].errorCode).toBe('delayed');
    expect((await t.overview.listOperations({ asAdmin: true }, 'd1'))[0].errorCode).toBe('insufficient_balance');
  });

  it('asks the registrar again unless the domain is gone', async () => {
    const t = createManagedDomain();

    await t.overview.refresh(OWN, 'd1');
    expect(t.lifecycle.run).toHaveBeenCalledTimes(1);

    t.domain.status = 'ended';
    await t.overview.refresh(OWN, 'd1');
    expect(t.lifecycle.run).toHaveBeenCalledTimes(1);
  });
});
