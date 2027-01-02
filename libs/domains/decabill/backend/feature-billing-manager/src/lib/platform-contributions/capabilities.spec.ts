import { CAPABILITIES, type CapabilitiesSource, TENANTS } from '@decabill/platform-api';
import type { Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AccountingConfigService } from '../accounting/services/accounting-config.service';
import { PostalLetterService } from '../postal-providers/postal-letter.service';
import { DatevExportConfigService } from '../services/datev-export-config.service';
import { EInvoiceFormatConfigService } from '../services/e-invoice-format-config.service';

import { PLATFORM_CONTRIBUTIONS } from './platform-contributions.constants';

describe('capabilities of the business areas', () => {
  const accounting = {
    isEnabled: jest.fn(),
    getConfig: () => ({ country: 'DE' }),
    getMissingCorePrerequisites: jest.fn(),
  };
  const datev = {
    isEnabled: () => false,
    isUnifiedExportAllowedForTenant: (tenantId: string) => tenantId === 'default',
  };
  const formats = {
    list: () => [{ format: 'xrechnung', label: 'XRechnung', extension: 'xml' }],
    getDefault: () => 'xrechnung',
  };
  const postalDelivery = { available: true, provider: 'pingen', providerName: 'Pingen' };
  const sources = PLATFORM_CONTRIBUTIONS.flatMap(({ key, contributes }) =>
    (contributes ?? [])
      .filter(({ type }) => type === CAPABILITIES.id)
      .map(({ value }) => [key, value as Type<CapabilitiesSource>] as const),
  );
  const listCapabilities = async (tenantId: string) => {
    const module = await Test.createTestingModule({
      providers: [
        ...sources.map(([, source]) => source),
        { provide: AccountingConfigService, useValue: accounting },
        { provide: DatevExportConfigService, useValue: datev },
        { provide: EInvoiceFormatConfigService, useValue: formats },
        { provide: PostalLetterService, useValue: { getAvailability: () => postalDelivery } },
        { provide: TENANTS, useValue: { isGlobalViewsAllowed: (id: string) => id === 'default' } },
      ],
    }).compile();

    return Object.fromEntries(sources.map(([key, source]) => [key, module.get(source).listCapabilities(tenantId)]));
  };

  it('tell what is switched on', async () => {
    accounting.isEnabled.mockReturnValue(true);

    expect(await listCapabilities('default')).toEqual({
      accounting: {
        accountingEnabled: true,
        accountingGlobalAccess: true,
        accountingCountry: 'DE',
        accountingMissingPrerequisites: [],
      },
      datev: { datevExportEnabled: false, unifiedExportAllowed: true },
      invoices: {
        einvoiceFormats: [{ format: 'xrechnung', label: 'XRechnung' }],
        einvoiceDefaultFormat: 'xrechnung',
      },
      letters: { postalDelivery },
    });
  });

  it('tell what accounting still needs', async () => {
    accounting.isEnabled.mockReturnValue(false);
    accounting.getMissingCorePrerequisites.mockReturnValue(['BILLING_ACCOUNTING_ENABLED']);

    expect((await listCapabilities('default'))['accounting']).toEqual({
      accountingEnabled: false,
      accountingGlobalAccess: false,
      accountingCountry: null,
      accountingMissingPrerequisites: ['BILLING_ACCOUNTING_ENABLED'],
    });
  });

  it('give functions for all tenants only to those who may see them', async () => {
    accounting.isEnabled.mockReturnValue(true);

    const { accounting: answer, datev: exports } = await listCapabilities('acme');

    expect(answer).toMatchObject({ accountingEnabled: true, accountingGlobalAccess: false });
    expect(exports).toMatchObject({ unifiedExportAllowed: false });
  });
});
