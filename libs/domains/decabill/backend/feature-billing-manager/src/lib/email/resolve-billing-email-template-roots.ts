import * as path from 'path';

/** Folders of the areas. In the build all files lie together. */
const AREA_FOLDERS = [
  'notifications/cloud-accounts/templates',
  'notifications/dns/templates',
  'notifications/documents/templates',
  'notifications/dunning/templates',
  'notifications/invoices/templates',
  'notifications/offers/templates',
  'notifications/payments/templates',
  'notifications/profiles/templates',
  'notifications/shipping/templates',
  'notifications/subscriptions/templates',
];

/**
 * Resolve template roots for Decabill email Handlebars files
 * (the layout lies next to the PDF templates).
 */
export function resolveBillingEmailTemplateRoots(): string[] {
  return [
    path.join(__dirname, 'templates'),
    path.join(__dirname, '..', 'templates'),
    path.resolve(process.cwd(), 'templates'),
    path.resolve(process.cwd(), 'libs/domains/decabill/backend/feature-billing-manager/src/lib/templates'),
    ...AREA_FOLDERS.map((folder) => path.join(__dirname, '..', folder)),
  ];
}
