import { browserPage, defineAgenstraContributor } from '@forepath/agenstra/backend/util-contributor-host';

import { checkControllerRegistrations } from './agenstra-controller-application';
import { acceptBrowserPages } from './register-browser-page';

const page = { path: 'clients/:id/acme/callback' };
const registration = defineAgenstraContributor({
  key: 'acme',
  displayName: 'Acme',
  family: 'provider',
  apiVersion: 1,
  contributes: [browserPage(page)],
});

describe('pages of contributors', () => {
  it('can be read from the registrations', () => {
    expect(checkControllerRegistrations([registration]).contributions(browserPage)).toEqual([
      { registration, value: page },
    ]);
    expect(acceptBrowserPages.register({ registration, get: jest.fn() }, page)).toBeUndefined();
  });
});
