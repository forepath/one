import {
  DEFAULT_DOCUMENT_EXPIRY_DAYS,
  DEFAULT_DOCUMENT_REMINDER_FIRST_DAYS,
  DEFAULT_DOCUMENT_REMINDER_INTERVAL_DAYS,
  DOCUMENT_SIGNING_CODE_TTL_MINUTES,
  REFERENCE_DOCUMENT_DEFAULT_MAX_BYTES,
} from '@decabill/documents-api';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

/** Only positive values count. The limits of the settings page do not apply to values of the environment. */
const readPositive =
  (read: (raw: string) => number, fallback: number): ((raw: string | undefined) => number) =>
  (raw: string | undefined): number => {
    const value = read(raw ?? '');

    return Number.isFinite(value) && value > 0 ? value : fallback;
  };
const readDays = (fallback: number): ((raw: string | undefined) => number) =>
  readPositive((raw) => Number.parseInt(raw, 10), fallback);
const readMinutes = (raw: string): number => (Number.isInteger(Number(raw)) ? Number(raw) : Number.NaN);
const DAYS = { type: 'integer', category: 'documents', scope: 'tenant', min: 1 } as const;
const CONSENT = { type: 'text', category: 'documents', scope: 'tenant', maxLength: 4000 } as const;

/** Keys without a category only come from the environment and are not on the settings page. */
export const DOCUMENTS_SETTINGS = defineSettings('documents', {
  expiryDays: {
    ...DAYS,
    env: 'DOCUMENT_DEFAULT_EXPIRY_DAYS',
    max: 365,
    default: String(DEFAULT_DOCUMENT_EXPIRY_DAYS),
    parse: readDays(DEFAULT_DOCUMENT_EXPIRY_DAYS),
    description: 'Days that people have to sign a new document.',
  },
  reminderFirstDays: {
    ...DAYS,
    env: 'DOCUMENT_REMINDER_FIRST_DAYS',
    max: 90,
    default: String(DEFAULT_DOCUMENT_REMINDER_FIRST_DAYS),
    parse: readDays(DEFAULT_DOCUMENT_REMINDER_FIRST_DAYS),
    description: 'Days from the invitation to the first reminder.',
  },
  reminderIntervalDays: {
    ...DAYS,
    env: 'DOCUMENT_REMINDER_INTERVAL_DAYS',
    max: 90,
    default: String(DEFAULT_DOCUMENT_REMINDER_INTERVAL_DAYS),
    parse: readDays(DEFAULT_DOCUMENT_REMINDER_INTERVAL_DAYS),
    description: 'Days between further reminders.',
  },
  allowPaper: {
    env: 'DOCUMENT_ALLOW_PAPER_DEFAULT',
    type: 'boolean',
    category: 'documents',
    scope: 'tenant',
    default: false,
    description: 'Whether new documents can be signed on paper.',
  },
  consentText: {
    ...CONSENT,
    env: 'DOCUMENT_SIGNING_CONSENT_TEXT',
    description: 'What people agree to when they sign, in languages without a text of their own.',
  },
  consentTextEn: {
    ...CONSENT,
    env: 'DOCUMENT_SIGNING_CONSENT_TEXT_EN',
    description: 'What people agree to when they sign an English document.',
  },
  consentTextDe: {
    ...CONSENT,
    env: 'DOCUMENT_SIGNING_CONSENT_TEXT_DE',
    description: 'What people agree to when they sign a German document.',
  },
  codeTtlMinutes: {
    env: 'DOCUMENT_SIGNING_CODE_TTL_MINUTES',
    type: 'integer',
    category: 'documents',
    scope: 'tenant',
    min: 5,
    max: 60,
    default: String(DOCUMENT_SIGNING_CODE_TTL_MINUTES),
    parse: readPositive(readMinutes, DOCUMENT_SIGNING_CODE_TTL_MINUTES),
    description: 'Minutes that an emailed code for signing is valid.',
  },
  /** The next six are on the settings page through the list of the application, which keeps their order. */
  paymentDueDays: {
    env: 'BILLING_DEFAULT_PAYMENT_DUE_DAYS',
    type: 'integer',
    parse: (raw) => raw,
    description: 'Days to pay when neither the document nor its plan says it.',
  },
  deliveryTermsCode: {
    env: 'BILLING_DEFAULT_DELIVERY_TERMS_CODE',
    type: 'string',
    description: 'Terms of delivery when neither the document nor its plan names them.',
  },
  deliveryTermsPlace: {
    env: 'BILLING_DEFAULT_DELIVERY_TERMS_PLACE',
    type: 'string',
    description: 'Place for the default terms of delivery.',
  },
  deliveryTermsText: {
    env: 'BILLING_DEFAULT_DELIVERY_TERMS_TEXT',
    type: 'text',
    description: 'Own text for the default terms of delivery.',
  },
  deliveryTermsTextEn: {
    env: 'BILLING_DEFAULT_DELIVERY_TERMS_TEXT_EN',
    type: 'text',
    description: 'Own text for the default terms of delivery in English documents.',
  },
  deliveryTermsTextDe: {
    env: 'BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE',
    type: 'text',
    description: 'Own text for the default terms of delivery in German documents.',
  },
  referenceMaxBytes: {
    env: 'BILLING_REFERENCE_DOCUMENT_MAX_BYTES',
    type: 'integer',
    default: String(REFERENCE_DOCUMENT_DEFAULT_MAX_BYTES),
    parse: readPositive(Number, REFERENCE_DOCUMENT_DEFAULT_MAX_BYTES),
    description: 'Highest size of a file that belongs to a reference or to an invoice of a supplier.',
  },
  /** The schedules of the jobs read these three themselves. */
  completionInterval: {
    env: 'DOCUMENT_COMPLETION_RETRY_INTERVAL',
    type: 'duration',
    default: '5m',
    restartRequired: true,
    description: 'How often the completion of signed documents is tried again.',
  },
  remindersInterval: {
    env: 'DOCUMENT_REMINDERS_SCHEDULER_INTERVAL',
    type: 'duration',
    default: '1h',
    restartRequired: true,
    description: 'How often open documents are checked for reminders.',
  },
  expirationInterval: {
    env: 'DOCUMENT_EXPIRATION_SCHEDULER_INTERVAL',
    type: 'duration',
    default: '15m',
    restartRequired: true,
    description: 'How often open documents are checked for their deadline.',
  },
});
