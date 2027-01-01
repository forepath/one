import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { OUTPUT_LANGUAGES } from '@forepath/shared/backend';
import { EmailTemplateRendererService, resolveEmailSubject } from '@forepath/shared/backend/util-email';

import { BILLING_MESSAGES } from '../i18n/billing-messages';

import { BILLING_EMAIL_SUBJECTS } from './billing-email-subject.constants';
import { resolveBillingEmailTemplateRoots } from './resolve-billing-email-template-roots';

/** Every optional value set, so every branch with a translated text renders. */
const FULL_CONTEXT: Record<string, unknown> = {
  recipientName: 'Ada',
  companyName: 'Acme GmbH',
  companyFrom: {
    name: 'Acme GmbH',
    lines: ['Street 1', '12345 City'],
    vatId: 'DE123456789',
    email: 'billing@acme.test',
  },
  invoiceNumber: 'INV-1',
  creditNoteNumber: 'CN-1',
  creditAmountLabel: '4.50 EUR',
  amountLabel: '10.00 EUR',
  chargesLabel: '5.00 EUR',
  dueDateLabel: '01 Aug 2026',
  deadlineLabel: '01 Sept 2026',
  customerReference: 'PO-77',
  levelName: 'Reminder',
  noticeNumber: 'DUN-1',
  caseNumber: 'CC-1',
  offerNumber: 'OFF-1',
  confirmationNumber: 'OFF-1-OC',
  expiresAtLabel: '31 Dec 2026',
  planName: 'Pro',
  subscriptionNumber: 'SUB-1',
  addonName: 'Backup',
  addons: [{ name: 'Backup', periodPrice: '5.95 EUR' }, { name: 'Free' }],
  periodEndDate: '30 Sept 2026',
  renewalDate: '01 Sept 2026',
  billInAdvance: true,
  effectiveDate: '31 Dec 2026',
  withdrawnAt: '19 Dec 2026',
  hostname: 'host-1',
  grantedAt: '19 Dec 2026, 14:05 UTC',
  shipmentNumber: 'SHP-1',
  carrierLabel: 'DHL',
  trackingNumber: 'TRK-1',
  trackingUrl: 'https://track.example.com/TRK-1',
  items: [{ quantity: '2', name: 'Cable', articleNumber: 'ART-1' }],
  withdrawalPeriodDays: 14,
  changes: [
    {
      subscriptionNumber: 'SUB-1',
      productName: 'Pro',
      oldNet: '10.00 EUR',
      oldTax: '1.90 EUR',
      oldTotal: '11.90 EUR',
      newNet: '12.00 EUR',
      newTax: '2.28 EUR',
      newTotal: '14.28 EUR',
    },
    { productName: 'Lite', oldNet: '1', oldTax: '0', oldTotal: '1', newNet: '2', newTax: '0', newTotal: '2' },
  ],
  groups: ['Invoices and credit notes'],
  referenceValue: 'PO-77',
  code: 'ABC123',
  expiryText: '2 hours',
  documentNumber: 'DOC-2026-00001',
  documentTitle: 'NDA',
  senderName: 'Acme GmbH',
  signingUrl: 'https://console.example.com/sign/token',
  personalLink: true,
  message: 'Please sign by Friday.',
  minutes: 15,
  documentId: 'a1b2c3d',
  title: 'CPU usage is high on Shop',
  facts: [{ label: 'Value', value: '95 %' }],
  isTest: true,
  isResolved: true,
  verifyUrl: 'https://console.example.com/verify?documentId=a1b2c3d',
  reason: 'Wrong address',
  networkName: 'office-mesh',
  peerNetworkName: 'partner-net',
};
/** Only what every publisher always sets (fallback greeting, no optional values). */
const MINIMAL_CONTEXT: Record<string, unknown> = {
  recipientName: 'Customer',
  greetingFallback: true,
  invoiceNumber: 'INV-1',
  creditNoteNumber: 'CN-1',
  amountLabel: '10.00 EUR',
  levelName: 'Reminder',
  noticeNumber: 'DUN-1',
  deadlineLabel: '01 Sept 2026',
  caseNumber: 'CC-1',
  offerNumber: 'OFF-1',
  planName: 'Pro',
  addonName: 'Backup',
  shipmentNumber: 'SHP-1',
  items: [],
  withdrawalPeriodDays: 14,
  changes: [],
  groups: [],
  code: 'ABC123',
  expiryText: '1 hour',
  documentNumber: 'DOC-2026-00001',
  documentTitle: 'NDA',
  senderName: 'Acme GmbH',
  signingUrl: 'https://console.example.com/documents/doc-1/sign',
  minutes: 15,
  networkName: 'office-mesh',
};
const TEMPLATE_KEYS = Object.keys(BILLING_EMAIL_SUBJECTS);

describe('billing email templates', () => {
  const renderer = new EmailTemplateRendererService();
  const roots = resolveBillingEmailTemplateRoots();

  it.each(OUTPUT_LANGUAGES.flatMap((language) => TEMPLATE_KEYS.map((key) => [key, language] as const)))(
    '%s renders in %s with full and minimal context',
    (templateKey, language) => {
      for (const context of [FULL_CONTEXT, MINIMAL_CONTEXT]) {
        const { html, text } = renderer.render(roots, templateKey, context, { messages: BILLING_MESSAGES, language });

        expect(html).toContain(`<html lang="${language}">`);
        expect(html).not.toMatch(/undefined|\{\w+\}/);
        expect(text).not.toMatch(/undefined|\{\w+\}|&quot;|&#x27;|&amp;/);
        expect(text.trim().length).toBeGreaterThan(0);
        expect(
          resolveEmailSubject(BILLING_EMAIL_SUBJECTS, templateKey, context, BILLING_MESSAGES.forLanguage(language)),
        ).not.toMatch(/undefined|\{\w+\}/);
      }
    },
  );

  it('has a subject for every email template (without one the email is never sent)', () => {
    const noEmail = /(-pdf|-labels|-cover-page)$/;
    const files = readdirSync(join(__dirname, '../templates'))
      .filter((name) => name.endsWith('.template.html'))
      .map((name) => name.replace('.template.html', ''));

    expect(files.filter((key) => !noEmail.test(key) && !TEMPLATE_KEYS.includes(key))).toEqual([]);
  });

  it('renders the invoice email in German (greeting, labels, VAT label, quotes)', () => {
    const { html, text } = renderer.render(roots, 'invoice-issued', FULL_CONTEXT, {
      messages: BILLING_MESSAGES,
      language: 'de',
    });

    expect(html).toContain('<html lang="de">');
    expect(html).toContain('Guten Tag Ada,');
    expect(html).toContain('Ihre Rechnung INV-1 steht ab sofort für Sie bereit.');
    expect(html).toContain('Gesamtbetrag: <strong>10.00 EUR</strong>');
    expect(html).toContain('Fällig am: <strong>01 Aug 2026</strong>');
    expect(html).toContain('USt-IdNr.: DE123456789');
    expect(text).toContain('Ihre Referenz: PO-77');
    expect(text).toContain('USt-IdNr.: DE123456789');
  });

  it('keeps the English wording', () => {
    const { html, text } = renderer.render(roots, 'addon-activated', FULL_CONTEXT, {
      messages: BILLING_MESSAGES,
      language: 'en',
    });

    expect(html).toContain('Dear Ada,');
    expect(html).toContain(
      'The addon &quot;Backup&quot; has been activated on your subscription &quot;Pro&quot; (SUB-1).',
    );
    expect(text).toContain('The addon "Backup" has been activated on your subscription "Pro" (SUB-1).');
    expect(text).toContain('VAT: DE123456789');
  });

  it('uses the generic salutation without a first name and German quotes', () => {
    const { text } = renderer.render(roots, 'subscription-canceled', MINIMAL_CONTEXT, {
      messages: BILLING_MESSAGES,
      language: 'de',
    });

    expect(text).toContain('Sehr geehrte Damen und Herren,');
    expect(text).toContain('Ihr Abonnement „Pro“ wurde beendet und der Zugang entfernt.');
  });

  it('names the swarm of an application, and tells a failed change from one that stopped working', () => {
    const text = (language: (typeof OUTPUT_LANGUAGES)[number], more: object) =>
      renderer.render(
        roots,
        'app-installation-failed',
        {
          ...FULL_CONTEXT,
          appTitle: 'Blog',
          installationName: 'blog, shop',
          serviceName: 'web',
          operation: 'update',
          ...more,
        },
        { messages: BILLING_MESSAGES, language },
      ).text;

    expect(text('en', {})).toContain('Applications tab of the service');
    expect(text('en', { inSwarm: true })).toContain('The update of Blog (blog, shop) on web did not complete.');
    expect(text('en', { inSwarm: true })).toContain('Applications tab of the swarm');
    expect(text('de', { inSwarm: true })).toContain('Im Tab Anwendungen des Swarms');

    for (const language of OUTPUT_LANGUAGES) {
      const problem = text(language, { inSwarm: true, hasProblem: true });

      expect(problem).toMatch(/swarm web ha.*: blog, shop/i);
      expect(problem).not.toMatch(/update|Dienst|service/i);
    }
  });

  it('escapes values inside translated HTML texts', () => {
    const { html } = renderer.render(
      roots,
      'subscription-resumed',
      { ...FULL_CONTEXT, planName: '<script>x</script>' },
      { messages: BILLING_MESSAGES, language: 'en' },
    );

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('builds German subjects', () => {
    const de = BILLING_MESSAGES.forLanguage('de');

    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'invoice-issued', { invoiceNumber: 'INV-9' }, de)).toBe(
      'Ihre Rechnung INV-9 ist verfügbar',
    );
    expect(
      resolveEmailSubject(
        BILLING_EMAIL_SUBJECTS,
        'subscription-renewal-reminder',
        { planName: 'Pro', billInAdvance: true },
        de,
      ),
    ).toBe('Bevorstehende Abrechnung Ihres Abonnements: Pro');
    expect(
      resolveEmailSubject(
        BILLING_EMAIL_SUBJECTS,
        'dunning-notice',
        { levelName: '1. Mahnung', invoiceNumber: 'INV-1' },
        de,
      ),
    ).toBe('1. Mahnung zur Rechnung INV-1');
  });

  it('renders the document emails in German (signature request, code, completion)', () => {
    const request = renderer.render(roots, 'document-signature-requested', FULL_CONTEXT, {
      messages: BILLING_MESSAGES,
      language: 'de',
    });
    const code = renderer.render(roots, 'document-signing-code', FULL_CONTEXT, {
      messages: BILLING_MESSAGES,
      language: 'de',
    });
    const completed = renderer.render(roots, 'document-completed', FULL_CONTEXT, {
      messages: BILLING_MESSAGES,
      language: 'en',
    });
    const de = BILLING_MESSAGES.forLanguage('de');

    expect(request.text).toContain('Acme GmbH bittet Sie, das Dokument „NDA“ (DOC-2026-00001) zu unterschreiben.');
    expect(request.text).toContain('Dokument prüfen und unterschreiben: https://console.example.com/sign/token');
    expect(request.text).toContain('Dieser Link ist persönlich');
    expect(code.html).toContain('ABC123');
    expect(code.text).toContain('Der Code ist 15 Minuten gültig.');
    expect(completed.text).toContain('The signed document with its signature protocol is attached.');
    expect(completed.text).toContain('with the Document ID a1b2c3d');
    expect(
      resolveEmailSubject(
        BILLING_EMAIL_SUBJECTS,
        'document-signature-requested',
        { documentTitle: 'NDA', documentNumber: 'DOC-2026-00001' },
        de,
      ),
    ).toBe('Bitte unterschreiben: NDA (DOC-2026-00001)');
  });

  it('builds the same English subjects with and without the catalog', () => {
    const en = BILLING_MESSAGES.forLanguage('en');

    for (const key of TEMPLATE_KEYS) {
      expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, key, FULL_CONTEXT, en)).toBe(
        resolveEmailSubject(BILLING_EMAIL_SUBJECTS, key, FULL_CONTEXT),
      );
    }
  });
});
