import { ProfilesEmailsService } from '@forepath/decabill/backend';

import { createEmails } from './customer-emails.testing';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({
  __esModule: true,
  ...jest.requireActual('@forepath/decabill/backend/util-tenant-query'),
}));

describe('ProfilesEmailsService', () => {
  const emailDispatcher = { publish: jest.fn() };
  const customerProfilesRepository = { findByUserId: jest.fn() };
  const usersRepository = { findByIdForTenant: jest.fn() };
  const profile = {
    email: 'billing@example.com',
    firstName: 'Ada',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    emailDispatcher.publish.mockResolvedValue(undefined);
    customerProfilesRepository.findByUserId.mockResolvedValue(profile);
    usersRepository.findByIdForTenant.mockResolvedValue(null);
  });

  describe('custom notification routing', () => {
    const tenantRequired = () => 'tenant-a';
    const queryBuilder = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn(),
    };
    const dataSource = { getRepository: jest.fn(() => ({ createQueryBuilder: () => queryBuilder })) };
    let routed: ProfilesEmailsService;
    const routedProfile = {
      email: 'main@example.com',
      firstName: 'Ada',
      notificationRouting: {
        invoicing: { email: 'ap@example.com', cc: ['controller@example.com', 'AP@example.com'] },
        payments: { email: 'treasury@example.com', cc: [] },
        sales: { email: 'purchasing@example.com', cc: [] },
        contracts: { email: 'legal@example.com', cc: [] },
        service: { email: 'ops@example.com', cc: ['oncall@example.com'] },
      },
    };

    beforeEach(() => {
      jest
        .spyOn(jest.requireMock('@forepath/decabill/backend/util-tenant-query'), 'getRequiredTenantId')
        .mockImplementation(tenantRequired);
      queryBuilder.getMany.mockResolvedValue([]);
      customerProfilesRepository.findByUserId.mockResolvedValue(routedProfile);
      routed = new ProfilesEmailsService(
        createEmails(
          emailDispatcher as never,
          customerProfilesRepository as never,
          usersRepository as never,
          dataSource.getRepository() as never,
        ),
      );
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    function lastPublish(): { to: string; cc?: string[] } {
      return emailDispatcher.publish.mock.calls.at(-1)?.[0] as { to: string; cc?: string[] };
    }

    it('copies the routing change notice to the account email when it differs', async () => {
      usersRepository.findByIdForTenant.mockResolvedValue({ email: 'login@example.com' });
      await routed.publishNotificationRoutingChanged('user-1', ['payments'] as never, 'old@example.com');
      expect(lastPublish()).toEqual(expect.objectContaining({ to: 'old@example.com', cc: ['login@example.com'] }));

      await routed.publishNotificationRoutingChanged('user-1', ['payments'] as never, 'LOGIN@example.com');
      expect(lastPublish()).not.toHaveProperty('cc');

      customerProfilesRepository.findByUserId.mockResolvedValue(null);
      await routed.publishNotificationRoutingChanged('user-1', ['payments'] as never, null);
      expect(lastPublish()).toEqual(expect.objectContaining({ to: 'login@example.com' }));
    });

    it('sends the routing change notice to the previous profile email, naming groups only', async () => {
      await expect(
        routed.publishNotificationRoutingChanged('user-1', ['invoicing'] as never, 'old@example.com'),
      ).resolves.toBe(true);

      expect(lastPublish()).toEqual(
        expect.objectContaining({
          eventType: 'customer_profile.notification_routing_changed',
          templateKey: 'notification-routing-changed',
          to: 'old@example.com',
          templateContext: { recipientName: 'Ada', groups: ['Invoices and credit notes'] },
        }),
      );
      expect(lastPublish()).not.toHaveProperty('cc');
    });
  });

  describe('output language', () => {
    const languages = {
      ofRecord: jest.fn((record: { language?: string | null } | null) => (record?.language === 'de' ? 'de' : 'en')),
      forProfile: jest.fn((p: { language?: string | null } | null) => (p?.language === 'de' ? 'de' : 'en')),
      defaultLanguage: jest.fn(() => 'de'),
    };
    let localized: ProfilesEmailsService;

    beforeEach(() => {
      localized = new ProfilesEmailsService(
        createEmails(
          emailDispatcher as never,
          customerProfilesRepository as never,
          usersRepository as never,
          undefined,
          languages as never,
        ),
      );
    });

    function lastPublish(): Record<string, unknown> & { templateContext: Record<string, unknown> } {
      return emailDispatcher.publish.mock.calls.at(-1)?.[0];
    }

    it('translates the routing group names', async () => {
      customerProfilesRepository.findByUserId.mockResolvedValue({ ...profile, language: 'de' });

      await localized.publishNotificationRoutingChanged('user-1', ['payments', 'sales'] as never, 'old@example.com');

      expect(lastPublish()).toEqual(
        expect.objectContaining({
          language: 'de',
          templateContext: { recipientName: 'Ada', groups: ['Zahlungen und Mahnungen', 'Angebote und Bestellungen'] },
        }),
      );
    });
  });
});
