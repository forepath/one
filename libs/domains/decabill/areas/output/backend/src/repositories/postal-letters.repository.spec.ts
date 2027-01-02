import { DeliverableDocumentType } from '@decabill/output-api';
import { PostalLetterStatus } from '@forepath/decabill/backend/util-contributor-host';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { PostalLettersRepository } from './postal-letters.repository';

describe('PostalLettersRepository', () => {
  const query = {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    getRawMany: jest.fn(async () => [{ status: 'sent', count: '3' }]),
  };
  const table = {
    create: jest.fn((values: object) => values),
    save: jest.fn(async (letter: object) => letter),
    findOne: jest.fn(async () => null),
    update: jest.fn(async () => ({ affected: 1 })),
    createQueryBuilder: jest.fn(() => query),
  };
  const repository = new PostalLettersRepository(table as never);
  const inTenant = <T>(run: () => Promise<T>) => runWithTenantId('acme', run);

  beforeEach(() => jest.clearAllMocks());

  it('finds the letter of an event of the provider in any tenant', async () => {
    await repository.findByProviderExternalId('pingen', 'ext-1');

    expect(table.findOne).toHaveBeenCalledWith({ where: { provider: 'pingen', externalId: 'ext-1' } });
  });

  it('finds the letter that was posted for the same delivery', async () => {
    const claimedAt = new Date('2026-11-25T09:00:00Z');

    await inTenant(() => repository.findByDocumentClaim(DeliverableDocumentType.INVOICE, 'i1', claimedAt));

    expect(table.findOne).toHaveBeenCalledWith({
      where: { tenantId: 'acme', documentType: 'invoice', documentId: 'i1', claimedAt },
    });
  });

  it('counts letters of the tenant only', async () => {
    await expect(inTenant(() => repository.countByStatus())).resolves.toEqual({ sent: 3 });

    expect(query.where).toHaveBeenCalledWith('letter.tenant_id = :tenantId', { tenantId: 'acme' });
  });

  it('changes the state only once when two events arrive at the same time', async () => {
    const change = () =>
      repository.transitionStatus('l1', PostalLetterStatus.SUBMITTED, PostalLetterStatus.SENT, 'Posted');

    await expect(change()).resolves.toBe(true);
    expect(table.update).toHaveBeenCalledWith(
      { id: 'l1', status: 'submitted' },
      { status: 'sent', statusReason: 'Posted' },
    );
    table.update.mockResolvedValueOnce({ affected: 0 });
    await expect(change()).resolves.toBe(false);
  });
});
