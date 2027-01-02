import { BILLING_DEFAULT_LANGUAGE_KEY, DEFAULT_DOCUMENT_BRAND_COLOR } from '@decabill/platform-api';
import { DEFAULT_TENANT } from '@forepath/shared/backend/util-http-context';
import { OUTPUT_LANGUAGES, resolveOutputLanguage } from '@forepath/shared/backend/util-i18n';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import { parseTenantFrontendUrls } from '../utils/tenant-frontend-url.utils';

import { DOCUMENT_BRAND_COLOR_KEY, DOCUMENT_LOGO_KEY } from './document-branding.constants';

const issuer = { category: 'issuer', scope: 'tenant' } as const;
const documents = { category: 'documents', scope: 'tenant' } as const;

export const PLATFORM_SETTINGS = defineSettings('platform', {
  issuerName: {
    ...issuer,
    env: 'BILLING_ISSUER_NAME',
    type: 'string',
    description: 'Name of the company on invoices and offers.',
  },
  issuerVatId: {
    ...issuer,
    env: 'BILLING_ISSUER_VAT_ID',
    type: 'string',
    maxLength: 32,
    description: 'VAT id of the company.',
  },
  issuerTaxNumber: {
    ...issuer,
    env: 'BILLING_ISSUER_TAX_NUMBER',
    type: 'string',
    maxLength: 64,
    description: 'Tax number of the company.',
  },
  issuerSiren: {
    ...issuer,
    env: 'BILLING_ISSUER_SIREN',
    type: 'string',
    maxLength: 16,
    pattern: '^[0-9 ]+$',
    description: 'SIREN of a company in France.',
  },
  issuerAddressLine1: {
    ...issuer,
    env: 'BILLING_ISSUER_ADDRESS_LINE1',
    type: 'string',
    description: 'Street and number of the company.',
  },
  issuerPostalCode: {
    ...issuer,
    env: 'BILLING_ISSUER_POSTAL_CODE',
    type: 'string',
    maxLength: 32,
    description: 'Postal code of the company.',
  },
  issuerCity: { ...issuer, env: 'BILLING_ISSUER_CITY', type: 'string', description: 'City of the company.' },
  issuerCountry: {
    ...issuer,
    env: 'BILLING_ISSUER_COUNTRY',
    type: 'string',
    maxLength: 2,
    pattern: '^[A-Za-z]{2}$',
    default: 'DE',
    description: 'Country of the company as a two-letter code.',
  },
  issuerEmail: {
    ...issuer,
    env: 'BILLING_ISSUER_EMAIL',
    type: 'email',
    description: 'Email address of the company on documents.',
  },
  issuerContactName: {
    ...issuer,
    env: 'BILLING_ISSUER_CONTACT_NAME',
    type: 'string',
    maxLength: 120,
    description: 'Contact on invoices, a person or department. Required for XRechnung.',
  },
  issuerContactPhone: {
    ...issuer,
    env: 'BILLING_ISSUER_CONTACT_PHONE',
    type: 'string',
    maxLength: 40,
    pattern: '^\\+?[0-9 ()/.-]{3,40}$',
    description: 'Telephone number of the contact. Required for XRechnung.',
  },
  issuerBank: { ...issuer, env: 'BILLING_ISSUER_BANK', type: 'string', description: 'Name of the bank.' },
  issuerIban: {
    ...issuer,
    env: 'BILLING_ISSUER_IBAN',
    type: 'string',
    maxLength: 34,
    description: 'IBAN for payments by bank transfer.',
  },
  issuerBic: {
    ...issuer,
    env: 'BILLING_ISSUER_BIC',
    type: 'string',
    maxLength: 11,
    description: 'BIC of the bank.',
  },
  defaultLanguage: {
    ...documents,
    env: BILLING_DEFAULT_LANGUAGE_KEY,
    type: 'enum',
    options: OUTPUT_LANGUAGES,
    default: 'en',
    parse: resolveOutputLanguage,
    description: 'Language of documents and emails for people who have not chosen one.',
  },
  documentLogo: {
    ...documents,
    env: DOCUMENT_LOGO_KEY,
    type: 'image',
    maxLength: 65536,
    description: 'Logo on documents.',
  },
  documentBrandColor: {
    ...documents,
    env: DOCUMENT_BRAND_COLOR_KEY,
    type: 'color',
    maxLength: 7,
    default: DEFAULT_DOCUMENT_BRAND_COLOR,
    description: 'Color of lines and the heads of tables on documents.',
  },
  frontendUrl: {
    env: 'BILLING_FRONTEND_URL',
    type: 'url',
    category: 'links',
    description: 'Address of the console for links in emails and the way back from a payment.',
  },
  tenantFrontendUrls: {
    env: 'TENANT_FRONTEND_URLS',
    type: 'list',
    category: 'links',
    maxLength: 8192,
    parse: parseTenantFrontendUrls,
    description: 'Addresses of the console for single tenants: `tenant=address`, separated by commas.',
  },
  /** Belongs to the payments. Its address is used when `BILLING_FRONTEND_URL` is missing. */
  legacyReturnUrl: {
    env: 'STRIPE_CHECKOUT_SUCCESS_URL',
    type: 'url',
    description: 'Address to which Stripe sends people back after a payment.',
  },
  globalViewTenants: {
    env: 'TENANTS_ALLOW_GLOBAL_VIEWS',
    type: 'list',
    default: DEFAULT_TENANT,
    parse: (raw) => {
      const tenants = (raw ?? '')
        .split(',')
        .map((tenant) => tenant.trim())
        .filter(Boolean);

      return tenants.length ? tenants : [DEFAULT_TENANT];
    },
    description: 'Tenants whose administrators may see all tenants, separated by commas.',
  },
});
