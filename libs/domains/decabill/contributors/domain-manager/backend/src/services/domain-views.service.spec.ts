import { DAY_MS } from '../constants/domain-manager.constants';
import { createManagedDomain } from '../testing/managed-domain.testing';

const OWN = { userId: 'u1' };

describe('DomainViewsService', () => {
  it('shows what can be changed and when the domain is renewed', async () => {
    const t = createManagedDomain({}, { privacy: false });
    const view = await t.overview.get(OWN, 'd1');

    expect(view.capabilities).toMatchObject({ privacy: false, dnssec: true, renew: true, retry: false });
    expect(view.renewsAt).not.toBeNull();

    t.contract.endsAt = new Date(Date.now() + 60 * DAY_MS);
    expect((await t.overview.get(OWN, 'd1')).renewsAt).toBeNull();
  });

  it('shows trouble with the operator account to staff, customers only see a delay', async () => {
    const problem = { status: 'ordered', errorCode: 'insufficient_balance', activatedAt: null } as const;

    expect((await createManagedDomain(problem).overview.get(OWN, 'd1')).errorCode).toBe('delayed');
    expect((await createManagedDomain(problem).overview.get({ asAdmin: true }, 'd1')).errorCode).toBe(
      'insufficient_balance',
    );
    // Their own account is theirs to fix.
    expect(
      (await createManagedDomain({ ...problem, customerCloudAccountId: 'a1' }).overview.get(OWN, 'd1')).errorCode,
    ).toBe('insufficient_balance');
    expect(
      (await createManagedDomain({ ...problem, errorCode: 'invalid_contact' }).overview.get(OWN, 'd1')).errorCode,
    ).toBe('invalid_contact');
  });
});
