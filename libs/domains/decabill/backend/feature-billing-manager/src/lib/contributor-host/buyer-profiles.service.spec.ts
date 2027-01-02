import { VatIdValidationStatus } from '@decabill/tax-currency-api';

import { CustomerType } from '../constants/customer-type.constants';

import { BuyerProfilesService } from './buyer-profiles.service';

describe('BuyerProfilesService', () => {
  const profiles = { findByUserId: jest.fn() };
  const service = new BuyerProfilesService(profiles as never);

  it('gives only what the VAT depends on', async () => {
    const buyer = {
      country: 'FR',
      customerType: CustomerType.BUSINESS,
      vatId: 'FR12345678901',
      vatIdValidationStatus: VatIdValidationStatus.VALID,
    };

    profiles.findByUserId.mockResolvedValue({ id: 'p1', email: 'a@example.com', ...buyer });

    await expect(service.findBuyer('u1')).resolves.toEqual(buyer);
    expect(profiles.findByUserId).toHaveBeenCalledWith('u1');
  });

  it('knows no buyer without a profile', async () => {
    profiles.findByUserId.mockResolvedValue(null);

    await expect(service.findBuyer('u1')).resolves.toBeNull();
  });
});
