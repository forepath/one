import { ReferenceDocumentOwner } from '@decabill/documents-api';
import { NotFoundException } from '@nestjs/common';

import { ReferenceDocumentOwnersService } from './reference-document-owners.service';

describe('ReferenceDocumentOwnersService', () => {
  const access = { isAdmin: true };
  const source = (ownerType: ReferenceDocumentOwner, userId: string | null, locked: boolean) => ({
    ownerType,
    getOwner: jest.fn(async () => ({ userId })),
    isLocked: jest.fn(async () => locked),
  });
  const references = source(ReferenceDocumentOwner.CUSTOMER_REFERENCE, 'u1', false);
  const invoices = source(ReferenceDocumentOwner.SUPPLIER_INVOICE, null, true);

  it('asks areas and the application', async () => {
    const owners = new ReferenceDocumentOwnersService({ contributions: () => [{ value: references }] } as never, {
      listOwnerSources: () => [invoices],
    });

    await expect(owners.getOwner('customer_reference', 'r1', access)).resolves.toEqual({ userId: 'u1' });
    expect(references.getOwner).toHaveBeenCalledWith('r1', access);
    await expect(owners.isLocked('customer_reference', 'r1')).resolves.toBe(false);
    await expect(owners.isLocked('supplier_invoice', 'i1')).resolves.toBe(true);
  });

  it('finds nothing for owners that nobody knows, and keeps their documents', async () => {
    const owners = new ReferenceDocumentOwnersService({ contributions: () => [] } as never);

    await expect(owners.getOwner('supplier_invoice', 'i1', access)).rejects.toThrow(NotFoundException);
    await expect(owners.isLocked('supplier_invoice', 'i1')).resolves.toBe(true);
  });
});
