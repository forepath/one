import type {
  CollectionCaseSubmission,
  CollectionEmailsApi,
  CollectionSettingsApi,
} from '@forepath/decabill/backend/util-contributor-host';

import { ManualCollection } from './manual.collection';

describe('ManualCollection', () => {
  const settings = { getCollectionConfig: jest.fn() };
  const emails = { publishCollectionCaseFile: jest.fn() };
  const provider = new ManualCollection(
    settings as unknown as CollectionSettingsApi,
    emails as unknown as CollectionEmailsApi,
  );
  const submission = {
    caseId: 'case-1',
    caseNumber: 'C-1',
    idempotencyKey: 'collection-case-1',
    data: { invoice: { number: 'INV-1' }, claimTotal: 119, currency: 'EUR' },
    caseFile: { pdfStorageKey: 'case.pdf', jsonStorageKey: 'case.json' },
  } as unknown as CollectionCaseSubmission;

  beforeEach(() => {
    jest.resetAllMocks();
    settings.getCollectionConfig.mockReturnValue({ agencyName: 'Agency', agencyEmail: 'cases@agency.example' });
  });

  it('keeps its type and always works', () => {
    expect(provider.getType()).toBe('manual');
    expect(provider.isConfigured()).toBe(true);
  });

  it('is shown with the name of the agency', () => {
    expect(provider.getDisplayName()).toBe('Agency');
    settings.getCollectionConfig.mockReturnValue({ agencyName: null, agencyEmail: null });
    expect(provider.getDisplayName()).toBe('Manual handover');
  });

  it('sends the case file to the agency', async () => {
    emails.publishCollectionCaseFile.mockResolvedValue(true);

    await expect(provider.submitCase(submission)).resolves.toEqual({
      externalId: null,
      agencyName: 'Agency',
      sentTo: 'cases@agency.example',
    });
    expect(emails.publishCollectionCaseFile).toHaveBeenCalledWith({
      to: 'cases@agency.example',
      agencyName: 'Agency',
      caseNumber: 'C-1',
      invoiceNumber: 'INV-1',
      claimTotal: 119,
      currency: 'EUR',
      pdfStorageKey: 'case.pdf',
      jsonStorageKey: 'case.json',
      correlationId: 'collection-case-1',
    });
  });

  it('only stores the case file when the agency has no email address', async () => {
    settings.getCollectionConfig.mockReturnValue({ agencyName: 'Agency', agencyEmail: null });

    await expect(provider.submitCase(submission)).resolves.toEqual({
      externalId: null,
      agencyName: 'Agency',
      sentTo: null,
    });
    expect(emails.publishCollectionCaseFile).not.toHaveBeenCalled();
  });

  it('can be tried again when the email could not be queued', async () => {
    emails.publishCollectionCaseFile.mockResolvedValue(false);

    await expect(provider.submitCase(submission)).rejects.toMatchObject({ retryable: true });
  });
});
