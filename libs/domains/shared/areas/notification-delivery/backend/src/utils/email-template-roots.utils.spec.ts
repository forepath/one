import { IDENTITY_EMAIL_MESSAGES } from '@forepath/notification-delivery-api';
import {
  EmailTemplateRendererService,
  resetEmailTemplateCacheForTests,
  type EmailRenderOptions,
} from '@forepath/shared/backend/util-email';
import { MessageCatalog } from '@forepath/shared/backend/util-i18n';

import { resolveIdentityEmailTemplateRoots } from './email-template-roots.utils';

const messages = new MessageCatalog(IDENTITY_EMAIL_MESSAGES);

/** Renderer whose `render` always passes the identity catalog (the templates use `{{t}}`). */
function createRenderer(language?: EmailRenderOptions['language']) {
  const renderer = new EmailTemplateRendererService();

  return {
    render: (roots: string[], key: string, context: Record<string, unknown>) =>
      renderer.render(roots, key, context, { messages, language }),
  };
}

describe('resolveIdentityEmailTemplateRoots', () => {
  const roots = resolveIdentityEmailTemplateRoots();

  beforeEach(() => {
    resetEmailTemplateCacheForTests();
  });

  it('renders identity confirmation html and text', () => {
    const renderer = createRenderer();
    const result = renderer.render(roots, 'email-confirmation', {
      code: 'ABC123',
      companyName: 'Acme GmbH',
      companyFrom: {
        name: 'Acme GmbH',
        lines: ['Main St 1', '12345 Berlin', 'Germany'],
        vatId: 'DE123',
        email: 'billing@acme.example',
      },
    });

    expect(result.html).toContain('ABC123');
    expect(result.html).toContain('Confirm your email');
    expect(result.html).toContain('Acme GmbH');
    expect(result.html).toContain('email-header-company');
    expect(result.html).toContain('email-issuer-footer');
    expect(result.html).toContain('Main St 1');
    expect(result.html).toContain('VAT: DE123');
    expect(result.text).toContain('Acme GmbH');
    expect(result.text).toContain('ABC123');
    expect(result.text).toContain('billing@acme.example');
  });

  it('reuses compiled templates and layout on subsequent renders', () => {
    const renderer = createRenderer();

    renderer.render(roots, 'email-confirmation', { code: 'ONE' });
    const second = renderer.render(roots, 'email-confirmation', { code: 'TWO' });

    expect(second.html).toContain('TWO');
    expect(second.text).toContain('TWO');
  });

  it('omits text branding when company fields are missing or invalid', () => {
    const renderer = createRenderer();
    const withoutBrand = renderer.render(roots, 'email-confirmation', { code: 'XYZ' });
    const invalidFrom = renderer.render(roots, 'email-confirmation', {
      code: 'XYZ',
      companyFrom: null,
    });
    const blankName = renderer.render(roots, 'email-confirmation', {
      code: 'XYZ',
      companyFrom: { name: '   ', lines: ['ignored'] },
    });

    expect(withoutBrand.text).toContain('XYZ');
    expect(withoutBrand.text).not.toMatch(/^Acme/);
    expect(invalidFrom.text).toContain('XYZ');
    expect(blankName.text).not.toContain('ignored');
  });

  it('ignores non-object companyFrom and empty optional fields', () => {
    const renderer = createRenderer();
    const result = renderer.render(roots, 'password-reset', {
      code: 'RESET',
      companyFrom: 'not-an-object',
    });

    expect(result.html).toContain('RESET');
    expect(result.text).toContain('RESET');
    expect(result.text).not.toContain('From');
  });

  it('appends company footer without vat/email when omitted', () => {
    const renderer = createRenderer();
    const result = renderer.render(roots, 'email-confirmation', {
      code: 'CODE',
      companyFrom: {
        name: 'Solo Co',
        lines: ['Line 1', '', 12, 'Line 2'],
        vatId: '   ',
        email: '',
      },
    });

    expect(result.text).toContain('Solo Co');
    expect(result.text).toContain('Line 1');
    expect(result.text).toContain('Line 2');
    expect(result.text).not.toContain('VAT:');
  });

  it('renders the templates and footer in German', () => {
    const renderer = createRenderer('de');
    const result = renderer.render(roots, 'login-2fa', {
      code: 'DE42',
      companyFrom: { name: 'Acme GmbH', lines: ['Hauptstr. 1'], vatId: 'DE123' },
    });

    expect(result.html).toContain('<html lang="de">');
    expect(result.html).toContain('Anmeldung bestätigen');
    expect(result.html).toContain('USt-IdNr.: DE123');
    expect(result.text).toContain('Anmeldung bestätigen');
    expect(result.text).toContain('USt-IdNr.: DE123');
  });
});
