import type { DocumentLinksRepository } from '../repositories/document-links.repository';

import { DocumentsOfProfilesService } from './documents-of-profiles.service';

describe('DocumentsOfProfilesService', () => {
  const countDocumentsOf = jest.fn(async (linkType: string, targetId: string) => `${linkType}:${targetId}`);
  const service = new DocumentsOfProfilesService({ countDocumentsOf } as unknown as DocumentLinksRepository);

  it('counts by the kind of profile', async () => {
    expect([
      await service.countForCustomer({ profileId: 'p1' }),
      await service.countForSupplier('p2'),
      await service.countForEmployee({ profileId: 'p3' }),
    ]).toEqual([
      { documents: 'customer_profile:p1' },
      { documents: 'supplier_profile:p2' },
      { documents: 'employee_profile:p3' },
    ]);
  });
});
