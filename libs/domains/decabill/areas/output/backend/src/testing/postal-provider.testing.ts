import { PostalLetterStatus } from '@forepath/decabill/backend/util-contributor-host';

type TestPostalProvider = Record<
  | 'isConfigured'
  | 'printsDuplex'
  | 'sendLetter'
  | 'extractWebhookLetterId'
  | 'verifyWebhookSignature'
  | 'parseWebhookEvent',
  jest.Mock
> &
  Record<'getType' | 'getDisplayName' | 'getWebhookSignatureHeader', () => string>;

/** A postal service that takes every letter. */
export const createTestPostalProvider = (): TestPostalProvider => ({
  getType: () => 'pingen',
  getDisplayName: () => 'Pingen',
  isConfigured: jest.fn(() => true),
  printsDuplex: jest.fn(() => false),
  sendLetter: jest.fn(
    async (): Promise<object> => ({
      externalId: 'ext-1',
      status: PostalLetterStatus.SUBMITTED,
      pageCount: 3,
    }),
  ),
  getWebhookSignatureHeader: () => 'signature',
  extractWebhookLetterId: jest.fn((): string | null => 'ext-1'),
  verifyWebhookSignature: jest.fn(() => true),
  parseWebhookEvent: jest.fn(),
});
