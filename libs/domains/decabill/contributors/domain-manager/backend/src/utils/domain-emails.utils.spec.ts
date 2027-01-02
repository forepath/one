import { createDomainEmail } from './domain-emails.utils';

const TEXTS = { subject: 'About {domainName}', title: 'News', body: 'It is {domainName}.', action: 'Do something.' };

describe('createDomainEmail', () => {
  const email = createDomainEmail('domain-transfer-out', { en: TEXTS, de: TEXTS });

  it('has every text that its templates use in both languages', () => {
    const used = [...`${email.html}${email.text}`.matchAll(/t "(email\.domain[\w.]+)"/g)].map(([, key]) => key);

    expect(new Set(used)).toEqual(
      new Set(['title', 'body', 'expiresAt', 'action'].map((key) => `email.domainTransferOut.${key}`)),
    );

    for (const messages of [email.messages['en'], email.messages['de']]) {
      expect(Object.keys(messages)).toEqual(expect.arrayContaining([...used, 'email.domainTransferOut.subject']));
    }
  });

  it('goes to the recipients for services', () => {
    expect(email).toMatchObject({ template: 'domain-transfer-out', routing: 'service' });
    expect(email.messages['de']['email.domainTransferOut.expiresAt']).toBe('Läuft ab am {expiresAt}');
  });
});
