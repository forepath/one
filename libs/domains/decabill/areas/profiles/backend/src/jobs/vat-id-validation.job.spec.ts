import { vatIdValidationJob, VatIdValidationRunner } from './vat-id-validation.job';

describe('vat-id-validation job', () => {
  const unit = { profileId: 'p1', userId: 'u1', vatId: 'DE123456789' };

  it('checks the VAT id of one customer', async () => {
    const validateVatId = jest.fn();

    await new VatIdValidationRunner({ validateVatId } as never).run({ ...unit, tenantId: 'acme' });

    expect(validateVatId).toHaveBeenCalledWith(unit);
  });

  it('keeps its name and queue, and never shows the VAT id', () => {
    expect(vatIdValidationJob).toMatchObject({
      name: 'vat-id-validation',
      queue: 'accounting',
      visible: ['profileId'],
    });
    expect(vatIdValidationJob.id?.(unit)).toEqual(['vat-id-validation', 'p1', expect.not.stringContaining('DE123')]);
  });
});
