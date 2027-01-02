import { BadRequestException } from '@nestjs/common';

import { SupplierProfilesAdminService } from './supplier-profiles-admin.service';

describe('SupplierProfilesAdminService', () => {
  const repository = { listPage: jest.fn(), getById: jest.fn(), update: jest.fn(), delete: jest.fn() };
  const profiles = { create: jest.fn(), update: jest.fn(), revalidateVatId: jest.fn(), confirmVatId: jest.fn() };
  const trustScores = { ensureFreshSnapshot: jest.fn(), triggerRecomputeForProfileId: jest.fn() };
  const contributions = { assertDeletable: jest.fn() };
  const events = { publishSupplier: jest.fn(), publishCustomData: jest.fn() };
  const accountNumbers = { findDebtorNumber: jest.fn(), findCreditorNumber: jest.fn() };
  const service = new SupplierProfilesAdminService(
    repository as never,
    profiles as never,
    trustScores as never,
    contributions as never,
    events as never,
    accountNumbers,
  );
  const profile = {
    id: 's1',
    supplierNumber: 'SUP-000001',
    numberScope: '__shared__',
    firstName: 'Acme',
    lastName: 'GmbH',
    email: 'billing@acme.example',
    customData: { a: '1' },
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    jest.resetAllMocks();
    repository.getById.mockResolvedValue(profile);
    trustScores.ensureFreshSnapshot.mockImplementation(async (value: unknown) => value);
    accountNumbers.findCreditorNumber.mockResolvedValue(70001);
  });

  it('lists a page without custom data', async () => {
    repository.listPage.mockResolvedValue({ items: [profile], total: 7 });

    const page = await service.list(10, 20, 'acme');

    expect(repository.listPage).toHaveBeenCalledWith(10, 20, 'acme');
    expect(page).toMatchObject({ items: [{ id: 's1', isComplete: false }], total: 7, limit: 10, offset: 20 });
    expect(page.items[0]).not.toHaveProperty('customData');
  });

  it('shows the number in the accounting software, which a new supplier does not have', async () => {
    profiles.create.mockResolvedValue(profile);
    profiles.update.mockResolvedValue(profile);

    await expect(service.getById('s1')).resolves.toMatchObject({ datevCreditorNumber: 70001 });
    await expect(service.update('s1', { company: 'Acme' })).resolves.toMatchObject({ datevCreditorNumber: 70001 });
    await expect(service.create({ company: 'Acme' })).resolves.toMatchObject({ datevCreditorNumber: null });
    expect(events.publishSupplier.mock.calls).toEqual([
      ['updated', profile],
      ['created', profile],
    ]);
  });

  it('only deletes a supplier that no other area needs', async () => {
    contributions.assertDeletable.mockRejectedValueOnce(new BadRequestException('Supplier has invoices'));

    await expect(service.delete('s1')).rejects.toThrow('Supplier has invoices');
    expect(repository.delete).not.toHaveBeenCalled();

    await service.delete('s1');

    expect(contributions.assertDeletable).toHaveBeenCalledWith({ kind: 'supplier', profileId: 's1', userId: null });
    expect(repository.delete).toHaveBeenCalledWith('s1');
    expect(events.publishSupplier).toHaveBeenCalledWith('deleted', profile);
  });

  it('changes custom data and announces the name of the entry', async () => {
    await service.addCustomData('s1', 'b', '2');
    await service.updateCustomData('s1', 'a', '9');
    await service.deleteCustomData('s1', 'a');

    expect(repository.update.mock.calls).toEqual([
      ['s1', { customData: { a: '1', b: '2' } }],
      ['s1', { customData: { a: '9' } }],
      ['s1', { customData: {} }],
    ]);
    expect(events.publishCustomData.mock.calls).toEqual([
      ['supplier', 'added', { id: 's1' }, 'b'],
      ['supplier', 'updated', { id: 's1' }, 'a'],
      ['supplier', 'deleted', { id: 's1' }, 'a'],
    ]);
  });

  it.each(['__proto__', 'constructor', 'prototype'])('rejects the reserved custom data key %s', async (key) => {
    await expect(service.addCustomData('s1', key, 'x')).rejects.toThrow(BadRequestException);
    await expect(service.updateCustomData('s1', key, 'x')).rejects.toThrow(BadRequestException);
    await expect(service.deleteCustomData('s1', key)).rejects.toThrow(BadRequestException);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('calculates the trust score again after the VAT id was checked', async () => {
    profiles.revalidateVatId.mockResolvedValue(profile);
    profiles.confirmVatId.mockResolvedValue(profile);

    await service.revalidateVatId('s1');
    await service.markVatIdValidated('s1');

    expect(trustScores.triggerRecomputeForProfileId.mock.calls).toEqual([['s1'], ['s1']]);
  });
});
