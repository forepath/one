import { DunningEmailsService } from '@forepath/decabill/backend';

import { createEmails } from './customer-emails.testing';

describe('DunningEmailsService', () => {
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

  describe('output language', () => {
    const languages = {
      ofRecord: jest.fn((record: { language?: string | null } | null) => (record?.language === 'de' ? 'de' : 'en')),
      forProfile: jest.fn((p: { language?: string | null } | null) => (p?.language === 'de' ? 'de' : 'en')),
      defaultLanguage: jest.fn(() => 'de'),
    };
    let localized: DunningEmailsService;

    beforeEach(() => {
      localized = new DunningEmailsService(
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

    it('mails the collection agency in the tenant default language', async () => {
      await localized.publishCollectionCaseFile({
        to: 'agency@example.com',
        agencyName: 'Inkasso AG',
        caseNumber: 'CC-1',
        invoiceNumber: 'INV-1',
        claimTotal: 1500,
        currency: 'EUR',
        pdfStorageKey: 'p',
        jsonStorageKey: 'j',
        correlationId: 'c',
      });

      expect(lastPublish()).toEqual(
        expect.objectContaining({
          language: 'de',
          templateContext: expect.objectContaining({ amountLabel: '1.500,00 EUR' }),
        }),
      );
    });
  });
});
