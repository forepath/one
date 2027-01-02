import { IDENTITY_EMAIL_EVENTS, IDENTITY_EMAIL_SUBJECTS } from '../constants/identity-emails.constants';

import { withIdentityEmails } from './delivery-options.utils';

describe('withIdentityEmails', () => {
  it('has the emails of the sign-in in every application', () => {
    const { email } = withIdentityEmails({} as never);

    expect(email).toMatchObject({ emailEventCatalog: IDENTITY_EMAIL_EVENTS, subjectRegistry: IDENTITY_EMAIL_SUBJECTS });
    expect(email.messages).toBeDefined();
  });

  it('puts those of the application first', () => {
    const messages = {} as never;
    const { email } = withIdentityEmails({
      email: { templateRoots: ['/app'], emailEventCatalog: ['invoice.issued'], messages },
    } as never);

    expect(email.templateRoots[0]).toBe('/app');
    expect(email.emailEventCatalog).toEqual(['invoice.issued', ...IDENTITY_EMAIL_EVENTS]);
    expect(email.messages).toBe(messages);
  });
});
