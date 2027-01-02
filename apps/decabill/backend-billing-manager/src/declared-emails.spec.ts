import { checkDecabillRegistrations } from '@forepath/decabill/backend';
import { OUTPUT_LANGUAGES } from '@forepath/shared/backend';
import { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { EmailTemplateRendererService, resolveEmailSubject } from '@forepath/shared/backend/util-email';

import { AREAS } from './areas';
import { CONTRIBUTORS } from './contributors';

const DOCUMENT = {
  recipientName: 'Ada',
  documentNumber: 'DOC-2026-00001',
  documentTitle: 'NDA',
  senderName: 'Acme GmbH',
  signingUrl: 'https://console.example.com/sign/token',
  personalLink: true,
  message: 'Please sign by Friday.',
  code: 'ABC123',
  minutes: 15,
  documentId: 'a1b2c3d',
  verifyUrl: 'https://console.example.com/verify?documentId=a1b2c3d',
  reason: 'Wrong address',
};
/** Without values the texts show their names; a text chosen by its key needs one. */
const CONTEXT = { recipientName: 'Ada', operationText: 'email.common.greetingFallback' };

/** The emails that areas and contributors declare, with the layout and the texts of the application. */
describe('declared emails', () => {
  const set = checkDecabillRegistrations([...AREAS, ...CONTRIBUTORS]);
  const providers = AREAS.find(({ key }) => key === 'notification-delivery')?.providers ?? [];
  const [{ email }] = providers.flatMap((provider) =>
    'useFactory' in provider && provider.inject?.includes(RegistrationSet) ? [provider.useFactory(set)] : [],
  );
  const renderer = new EmailTemplateRendererService();
  const declared = [...new Set(set.events.flatMap((event) => event.email?.template ?? []))];
  const documents = declared.filter((template) => template.startsWith('document-'));
  const render = (template: string, language: 'de' | 'en', context: Record<string, unknown>) =>
    renderer.render(email.templateRoots, template, context, {
      messages: email.messages,
      templates: email.templates,
      language,
    });

  it.each(OUTPUT_LANGUAGES.flatMap((language) => declared.map((template) => [template, language] as const)))(
    '%s renders in %s',
    (template, language) => {
      const { html, text } = render(template, language, CONTEXT);

      expect(html).toContain(`<html lang="${language}">`);
      expect(text.trim()).not.toBe('');
    },
  );

  it.each(OUTPUT_LANGUAGES.flatMap((language) => documents.map((template) => [template, language] as const)))(
    '%s has all its values in %s',
    (template, language) => {
      for (const context of [DOCUMENT, { ...DOCUMENT, personalLink: false, message: undefined, reason: undefined }]) {
        const { html, text } = render(template, language, context);

        expect(html).not.toMatch(/undefined|\{\w+\}/);
        expect(text).not.toMatch(/undefined|\{\w+\}|&quot;|&#x27;|&amp;/);
        expect(
          resolveEmailSubject(email.subjectRegistry, template, context, email.messages.forLanguage(language)),
        ).not.toMatch(/undefined|\{\w+\}/);
      }
    },
  );

  it('say what a signer has to know', () => {
    const request = render('document-signature-requested', 'de', DOCUMENT);
    const code = render('document-signing-code', 'de', DOCUMENT);
    const completed = render('document-completed', 'en', DOCUMENT);

    expect(documents).toHaveLength(7);
    expect(request.text).toContain('Acme GmbH bittet Sie, das Dokument „NDA“ (DOC-2026-00001) zu unterschreiben.');
    expect(request.text).toContain('Dokument prüfen und unterschreiben: https://console.example.com/sign/token');
    expect(request.text).toContain('Dieser Link ist persönlich');
    expect(code.html).toContain('ABC123');
    expect(code.text).toContain('Der Code ist 15 Minuten gültig.');
    expect(completed.text).toContain('The signed document with its signature protocol is attached.');
    expect(completed.text).toContain('with the Document ID a1b2c3d');
    expect(
      resolveEmailSubject(
        email.subjectRegistry,
        'document-signature-requested',
        DOCUMENT,
        email.messages.forLanguage('de'),
      ),
    ).toBe('Bitte unterschreiben: NDA (DOC-2026-00001)');
  });
});
