import type { ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';

import type { NotificationLinks } from './notification-links.types';
import { createDecabillNotificationContext, createNotificationLinks } from './notification-links.utils';

describe('createNotificationLinks', () => {
  const params = {
    subscriptionId: 's',
    itemId: 'i',
    subscriptionNumber: 'SUB-1',
    invoiceNumber: 'R-1',
    offerNumber: 'O-1',
    documentId: 'd',
    customerCloudAccountId: 'c',
    customerDnsAccountId: 'n',
  };
  const open = (name: keyof NotificationLinks, isStaff: boolean, given: object = params) =>
    createNotificationLinks(createDecabillNotificationContext(() => isStaff))[name]({
      params: given,
    } as unknown as ServerNotificationEvent);

  it.each([
    ['service', ['/administration/subscriptions', 's', 'services', 'i', 'details']],
    ['adminService', ['/administration/subscriptions', 's', 'services', 'i', 'details']],
    ['subscriptions', ['/administration/subscriptions', 's', 'services', 'i', 'details']],
    ['document', ['/administration/documents', 'd']],
    ['signature', ['/administration/documents', 'd', 'sign']],
    ['cloudAccount', ['/administration/customer-profiles']],
    ['dnsAccount', ['/administration/customer-profiles']],
  ] as const)('lead staff from %s to the administration', (name, commands) => {
    expect(open(name, true)).toEqual({ commands });
  });

  it.each([
    ['endedSubscription', '/administration/subscriptions', { 'sub-q': 'SUB-1' }],
    ['invoice', '/administration/billing', { 'inv-q': 'R-1' }],
    ['offer', '/administration/offers', { 'off-q': 'O-1' }],
  ] as const)('search the list of staff for %s', (name, page, queryParams) => {
    expect(open(name, true)).toEqual({ commands: [page], queryParams });
  });

  it.each([
    ['service', ['/subscriptions', 's', 'services', 'i', 'details']],
    ['endedSubscription', ['/subscriptions']],
    ['invoice', ['/invoices']],
    ['offer', ['/offers']],
    ['document', ['/documents', 'd']],
    ['signature', ['/documents', 'd']],
    ['cloudAccount', ['/cloud-accounts', 'c']],
    ['dnsAccount', ['/cloud-accounts', 'dns', 'n']],
  ] as const)('lead customers from %s to their own pages', (name, commands) => {
    expect(open(name, false)).toEqual({ commands });
  });

  it.each([
    ['service', null],
    ['adminService', null],
    ['subscriptions', { commands: ['/subscriptions'] }],
    ['document', { commands: ['/documents'] }],
    ['cloudAccount', { commands: ['/cloud-accounts'] }],
    ['dnsAccount', { commands: ['/cloud-accounts', 'dns'] }],
  ] as const)('lead to the list when the entry of %s is unknown', (name, expected) => {
    expect(open(name, false, {})).toEqual(expected);
  });
});
