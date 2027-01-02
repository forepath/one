import { CustomerProfileAnswersService } from './customer-profile-answers.service';

describe('CustomerProfileAnswersService', () => {
  const currencies = { tenantDefaultCurrency: jest.fn(() => 'EUR'), openItems: jest.fn().mockResolvedValue([]) };
  const users = { findByIdForTenant: jest.fn().mockResolvedValue({ id: 'u1', email: 'login@example.com' }) };
  const channels = { isPostalDeliveryAvailable: () => true, supportsAutoPayment: () => true };
  const offers = {
    getCustomerCounts: jest.fn().mockResolvedValue({ pendingOffersCount: 2, actionRequiredOffersCount: 1 }),
    getAdminCountsByStatus: jest.fn().mockResolvedValue({ archived: 3 }),
  };
  const accountNumbers = { findDebtorNumber: jest.fn().mockResolvedValue(10001), findCreditorNumber: jest.fn() };
  const service = new CustomerProfileAnswersService(
    currencies as never,
    users as never,
    channels,
    offers,
    accountNumbers,
  );
  const profile = {
    id: 'p1',
    userId: 'u1',
    customerNumber: 'CUS-1',
    numberScope: '__shared__',
    billingCurrency: 'usd',
    defaultPaymentMethodExternalId: 'pm_secret',
    customData: { erp: '1' },
  } as never;

  it('hides from customers what only staff may see', async () => {
    const own = await service.toOwnProfile(profile);

    expect(own).toMatchObject({
      customerNumber: 'CUS-1',
      hasPaymentMethodOnFile: true,
      supportsAutoPayment: true,
      postalDeliveryAvailable: true,
      billingCurrency: 'USD',
      effectiveCurrency: 'USD',
      currencyChangeable: true,
      pendingOffersCount: 2,
      actionRequiredOffersCount: 1,
    });
    expect(own).not.toHaveProperty('numberScope');
    expect(own).not.toHaveProperty('customData');
    expect(own).not.toHaveProperty('datevDebtorNumber');
    expect(JSON.stringify(own)).not.toContain('pm_secret');
  });

  it('fills in defaults', () => {
    expect(service.toProfile({ id: 'p1', userId: 'u1' } as never)).toMatchObject({
      notificationRouting: {},
      language: null,
      preferredDeliveryChannel: 'email',
      orderReferenceRequired: false,
      autoBillingEnabled: false,
      hasPaymentMethodOnFile: false,
      billingCurrency: null,
      effectiveCurrency: 'EUR',
    });
  });

  it('adds what other areas know for staff', async () => {
    await expect(service.toDetail(profile)).resolves.toMatchObject({
      numberScope: '__shared__',
      datevDebtorNumber: 10001,
      userEmail: 'login@example.com',
      isComplete: false,
      offerCounts: { archived: 3 },
      customData: { erp: '1' },
    });
  });

  it('keeps the list short', () => {
    const item = service.toListItem(profile, 'login@example.com');

    expect(item).toMatchObject({ userEmail: 'login@example.com', effectiveCurrency: 'USD', isComplete: false });
    expect(item).not.toHaveProperty('customData');
  });
});
