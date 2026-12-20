import { VatIdValidationStatus } from '../constants/vat-id-validation.constants';

import { InternalSupplierTrustScoreProvider } from './internal-supplier-trust-score.provider';

describe('InternalSupplierTrustScoreProvider', () => {
  const profiles = { findByIdOrThrow: jest.fn() };
  const contracts = { countBySupplierId: jest.fn() };
  const invoices = { trustStatsBySupplierId: jest.fn() };
  const supplierProfilesService = { isProfileComplete: jest.fn() };
  const provider = new InternalSupplierTrustScoreProvider(
    profiles as never,
    contracts as never,
    invoices as never,
    supplierProfilesService as never,
  );
  const ids = (factors: Array<{ id: string; points: number }>) =>
    Object.fromEntries(factors.map((factor) => [factor.id, factor.points]));

  beforeEach(() => jest.resetAllMocks());

  it('rewards a well-documented, established supplier', async () => {
    profiles.findByIdOrThrow.mockResolvedValue({
      id: 'sup-1',
      vatId: 'DE123',
      country: 'DE',
      vatIdValidationStatus: VatIdValidationStatus.VALID,
    });
    supplierProfilesService.isProfileComplete.mockReturnValue(true);
    contracts.countBySupplierId.mockResolvedValue(1);
    invoices.trustStatsBySupplierId.mockResolvedValue({
      bookedMonths: 4,
      documented: 9,
      undocumented: 0,
      voided: 0,
      identityMismatches: 0,
    });

    const factors = await provider.evaluate('sup-1', { kind: 'supplier', profileId: 'sup-1', userId: null });

    expect(ids(factors)).toEqual({
      supplier_profile_complete: 10,
      supplier_vat_id_validated: 10,
      supplier_contract_on_file: 10,
      supplier_tenure: 20,
      supplier_documented_invoices: 25,
    });
    expect(invoices.trustStatsBySupplierId).toHaveBeenCalledWith('sup-1', { vatId: 'DE123', country: 'DE' });
  });

  it('penalises invalid VAT IDs, identity mismatches, voids and missing documents with caps', async () => {
    profiles.findByIdOrThrow.mockResolvedValue({ id: 'sup-2', vatIdValidationStatus: VatIdValidationStatus.INVALID });
    supplierProfilesService.isProfileComplete.mockReturnValue(false);
    contracts.countBySupplierId.mockResolvedValue(0);
    invoices.trustStatsBySupplierId.mockResolvedValue({
      bookedMonths: 1,
      documented: 0,
      undocumented: 7,
      voided: 5,
      identityMismatches: 3,
    });

    const factors = await provider.evaluate('sup-2');

    expect(ids(factors)).toEqual({
      supplier_vat_id_invalid: -25,
      supplier_identity_mismatch: -30,
      supplier_voided_invoices: -30,
      supplier_undocumented_invoices: -25,
    });
    expect(factors.every((factor) => factor.source === 'internal_supplier')).toBe(true);
  });
});
