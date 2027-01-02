import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import {
  IN_APP_NOTIFICATION_DEFAULT_MAX_PER_USER,
  IN_APP_NOTIFICATION_DEFAULT_RETENTION_DAYS,
  IN_APP_NOTIFICATIONS_DEFAULT_NAMESPACE,
} from './in-app-notification.constants';

const text = (env: string, description: string) => ({ env, type: 'string', description }) as const;

/** The products show some of them on their settings page, that is why they have no category here. */
export const NOTIFICATION_DELIVERY_SETTINGS = defineSettings('notification-delivery', {
  chatThrottleMs: {
    env: 'WEBHOOK_CHAT_THROTTLE_MS',
    type: 'integer',
    default: 60_000,
    min: 1,
    description: 'Time in which an endpoint gets at most one webhook about new chat messages.',
  },
  logRetentionDays: {
    env: 'WEBHOOK_DELIVERY_LOG_RETENTION_DAYS',
    type: 'integer',
    default: 30,
    min: 1,
    description: 'Days that webhook logs are kept, unless the endpoint says otherwise.',
  },
  logMaxEntries: {
    env: 'WEBHOOK_DELIVERY_LOG_MAX_ENTRIES',
    type: 'integer',
    default: 500,
    min: 1,
    description: 'Most webhook logs of an endpoint, unless the endpoint says otherwise.',
  },
  noticeRetentionDays: {
    env: 'IN_APP_NOTIFICATION_RETENTION_DAYS',
    type: 'integer',
    default: IN_APP_NOTIFICATION_DEFAULT_RETENTION_DAYS,
    min: 1,
    description: 'Days that notices of the consoles are kept.',
  },
  noticesPerUser: {
    env: 'IN_APP_NOTIFICATION_MAX_PER_USER',
    type: 'integer',
    default: IN_APP_NOTIFICATION_DEFAULT_MAX_PER_USER,
    min: 1,
    description: 'Most notices that are kept for a user.',
  },
  socketNamespace: {
    env: 'NOTIFICATIONS_WEBSOCKET_NAMESPACE',
    type: 'string',
    default: IN_APP_NOTIFICATIONS_DEFAULT_NAMESPACE,
    description: 'Socket.IO namespace of the notices.',
  },
  companyName: text('EMAIL_COMPANY_NAME', 'Company name in emails.'),
  companyAddressLine1: text('EMAIL_COMPANY_ADDRESS_LINE1', 'Street in the footer of emails.'),
  companyPostalCode: text('EMAIL_COMPANY_POSTAL_CODE', 'Postal code in the footer of emails.'),
  companyCity: text('EMAIL_COMPANY_CITY', 'City in the footer of emails.'),
  companyCountry: text('EMAIL_COMPANY_COUNTRY', 'Country code in the footer of emails.'),
  companyVatId: text('EMAIL_COMPANY_VAT_ID', 'VAT ID in the footer of emails.'),
  companyEmail: text('EMAIL_COMPANY_EMAIL', 'Email address in the footer of emails.'),
  issuerName: text('BILLING_ISSUER_NAME', 'Used when EMAIL_COMPANY_NAME is empty.'),
  issuerAddressLine1: text('BILLING_ISSUER_ADDRESS_LINE1', 'Used when EMAIL_COMPANY_ADDRESS_LINE1 is empty.'),
  issuerPostalCode: text('BILLING_ISSUER_POSTAL_CODE', 'Used when EMAIL_COMPANY_POSTAL_CODE is empty.'),
  issuerCity: text('BILLING_ISSUER_CITY', 'Used when EMAIL_COMPANY_CITY is empty.'),
  issuerCountry: text('BILLING_ISSUER_COUNTRY', 'Used when EMAIL_COMPANY_COUNTRY is empty.'),
  issuerVatId: text('BILLING_ISSUER_VAT_ID', 'Used when EMAIL_COMPANY_VAT_ID is empty.'),
  issuerEmail: text('BILLING_ISSUER_EMAIL', 'Used when EMAIL_COMPANY_EMAIL is empty.'),
});
