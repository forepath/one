import type { AddonEntity } from '../../entities/addon.entity';
import type { ServicePlanEntity } from '../../entities/service-plan.entity';
import { PricingService } from '../../services/pricing.service';

import { CustomerCloudCatalogSettingsService } from './customer-cloud-catalog-settings.service';

describe('CustomerCloudCatalogSettingsService', () => {
  const accounts = { providerSupported: jest.fn((id: string) => id === 'hetzner') };
  // 1 USD = 0.5 EUR
  const currencyPricing = { convert: jest.fn(async (amount: number) => ({ amount: amount / 2 })) };
  const catalogPrices = { deleteForTarget: jest.fn(), set: jest.fn() };
  const views = { validateInput: jest.fn(), save: jest.fn(), forTarget: jest.fn() };
  const service = new CustomerCloudCatalogSettingsService(
    accounts as never,
    currencyPricing as never,
    catalogPrices as never,
    views as never,
    new PricingService(),
  );
  const resolvePlan = (
    dto: object,
    more: Partial<Parameters<CustomerCloudCatalogSettingsService['resolvePlanColumns']>[0]> = {},
  ) => service.resolvePlanColumns({ dto, isNone: false, planProviders: ['hetzner'], baseCurrency: 'EUR', ...more });

  beforeEach(() => jest.clearAllMocks());

  describe('plans', () => {
    it('prohibits own accounts and takes the standard price by default', async () => {
      await expect(resolvePlan({})).resolves.toMatchObject({
        customerCloudAccountMode: 'prohibited',
        customerDnsAccountMode: 'prohibited',
        customerCloudPricingMode: 'standard',
        customerCloudBasePrice: null,
      });
    });

    it.each([
      [{ customerCloudAccountMode: 'optional' }, { isNone: true }, 'need a plan with a service type'],
      [{ customerCloudAccountMode: 'required' }, { planProviders: ['other'] }, 'None of the plan providers'],
      [{ customerDnsAccountMode: 'optional' }, { isNone: true }, 'Own DNS accounts need a plan'],
      [{ customerCloudPricingMode: 'custom' }, {}, 'needs a base price'],
    ])('refuses %j', async (dto, more, message) => {
      await expect(resolvePlan(dto, more)).rejects.toThrow(message);
    });

    it('keeps amounts in euros as they are', async () => {
      const dto = {
        customerCloudPricingMode: 'custom',
        customerCloudBasePrice: '12.34',
        customerCloudMarginFixed: '1',
      };

      await expect(resolvePlan(dto)).resolves.toMatchObject({
        customerCloudBasePrice: '12.34',
        customerCloudMarginFixed: '1',
        customerCloudBaseCurrencyBasePrice: null,
      });
      expect(currencyPricing.convert).not.toHaveBeenCalled();
    });

    it('converts amounts of another base currency and keeps what was entered', async () => {
      const dto = { customerCloudPricingMode: 'custom', customerCloudBasePrice: '10.01' };

      await expect(resolvePlan(dto, { baseCurrency: 'USD' })).resolves.toMatchObject({
        customerCloudBasePrice: '5.0050',
        customerCloudBaseCurrencyBasePrice: '10.01',
      });
      expect(dto.customerCloudBasePrice).toBe('5.0050');
    });

    it('only returns what an update changes', async () => {
      const existing = { baseCurrency: 'EUR', customerCloudAccountMode: 'optional' } as ServicePlanEntity;

      await expect(resolvePlan({ customerDnsAccountMode: 'required' }, { existing })).resolves.toEqual({
        customerDnsAccountMode: 'required',
      });
    });

    it('removes the own prices when the standard price applies', async () => {
      await service.syncPlanPrices({ id: 'p-1', customerCloudPricingMode: 'standard' } as ServicePlanEntity, []);

      expect(catalogPrices.deleteForTarget).toHaveBeenCalledWith('service_plan_customer_cloud', 'p-1');
      expect(views.save).not.toHaveBeenCalled();
    });

    it('stores the customer price in the base currency of the plan', async () => {
      const plan = {
        id: 'p-1',
        customerCloudPricingMode: 'custom',
        baseCurrency: 'USD',
        customerCloudBaseCurrencyBasePrice: '10.00',
        customerCloudMarginPercent: '10',
        customerCloudBaseCurrencyMarginFixed: '1.00',
      } as ServicePlanEntity;

      await service.syncPlanPrices(plan, [{ currency: 'GBP', amount: 9 }]);

      expect(views.save).toHaveBeenCalledWith(
        'service_plan_customer_cloud',
        'p-1',
        [{ currency: 'GBP', amount: 9 }],
        'USD',
      );
      expect(catalogPrices.set).toHaveBeenCalledWith('service_plan_customer_cloud', 'p-1', 'USD', 12);
    });
  });

  describe('add-ons', () => {
    it('converts the base price and needs one for own prices', async () => {
      const resolve = (dto: object, baseCurrency: string) => service.resolveAddonColumns({ dto, baseCurrency });

      await expect(resolve({ customerCloudPricingMode: 'custom' }, 'EUR')).rejects.toThrow('needs a base price');
      await expect(
        resolve({ customerCloudPricingMode: 'custom', customerCloudBasePrice: '3' }, 'USD'),
      ).resolves.toEqual({
        customerCloudPricingMode: 'custom',
        customerCloudBasePrice: '1.5000',
        customerCloudBaseCurrencyBasePrice: '3',
      });
    });

    it('changes nothing when an update does not name the price', async () => {
      const existing = { baseCurrency: 'EUR' } as AddonEntity;

      await expect(service.resolveAddonColumns({ dto: {}, existing, baseCurrency: 'EUR' })).resolves.toEqual({});
    });

    it('stores or removes the own price', async () => {
      const addon = { id: 'a-1', baseCurrency: 'JPY', customerCloudBaseCurrencyBasePrice: '99.6' } as AddonEntity;

      await service.syncAddonPrices({ ...addon, customerCloudPricingMode: 'custom' } as AddonEntity, undefined);
      expect(catalogPrices.set).toHaveBeenCalledWith('addon_customer_cloud', 'a-1', 'JPY', 100);

      await service.syncAddonPrices({ ...addon, customerCloudPricingMode: 'standard' } as AddonEntity, undefined);
      expect(catalogPrices.deleteForTarget).toHaveBeenCalledWith('addon_customer_cloud', 'a-1');
    });
  });

  it('returns the explicit prices of a plan and an add-on', async () => {
    views.forTarget.mockResolvedValue({ prices: [{ currency: 'USD', amount: 1 }], currencyPrices: [] });

    await expect(service.planPrices('p-1')).resolves.toEqual([{ currency: 'USD', amount: 1 }]);
    await service.addonPrices('a-1');

    expect(views.forTarget.mock.calls).toEqual([
      ['service_plan_customer_cloud', 'p-1', null, []],
      ['addon_customer_cloud', 'a-1', null, []],
    ]);
  });
});
