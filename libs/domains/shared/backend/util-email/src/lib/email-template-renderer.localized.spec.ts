import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { MessageCatalog } from '@forepath/shared/backend/util-i18n';

import { EMAIL_FOOTER_VAT_LABEL_KEY, EmailTemplateRendererService } from './email-template-renderer.service';
import { resetEmailTemplateCacheForTests } from './email-template.loader';

function writeTemplates(layout: string, body: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'email-tpl-'));

  fs.writeFileSync(path.join(root, 'email-layout.partial.html'), layout);
  fs.writeFileSync(path.join(root, 'greeting.template.html'), `{{#> email-layout}}${body}{{/email-layout}}`);
  fs.writeFileSync(path.join(root, 'greeting.template.txt'), body);

  return root;
}

describe('EmailTemplateRendererService (localized)', () => {
  const messages = new MessageCatalog({
    en: { 'g.hello': 'Hello {name}', [EMAIL_FOOTER_VAT_LABEL_KEY]: 'VAT:' },
    de: { 'g.hello': 'Hallo {name}', [EMAIL_FOOTER_VAT_LABEL_KEY]: 'USt-IdNr.:' },
  });

  beforeEach(() => resetEmailTemplateCacheForTests());

  it('renders t helpers and the lang attribute in the requested language', () => {
    const root = writeTemplates('<html lang="{{lang}}">{{> @partial-block}}</html>', '{{t "g.hello" name=n}}');
    const renderer = new EmailTemplateRendererService();
    const de = renderer.render(
      [root],
      'greeting',
      { n: 'Ada', companyFrom: { name: 'Acme', lines: [], vatId: 'DE1' } },
      {
        messages,
        language: 'de',
      },
    );
    const en = renderer.render([root], 'greeting', { n: 'Ada' }, { messages });

    expect(de.html).toBe('<html lang="de">Hallo Ada</html>');
    expect(de.text).toContain('USt-IdNr.: DE1');
    expect(en.html).toBe('<html lang="en">Hello Ada</html>');
  });

  it('keeps layout partials of different catalogs apart', () => {
    const first = writeTemplates('A[{{> @partial-block}}]', 'x');
    const second = writeTemplates('B[{{> @partial-block}}]', 'y');
    const renderer = new EmailTemplateRendererService();
    const other = new MessageCatalog({ en: {}, de: {} });

    expect(renderer.render([first], 'greeting', {}, { messages }).html).toBe('A[x]');
    expect(renderer.render([second], 'greeting', {}, { messages: other }).html).toBe('B[y]');
    expect(renderer.render([first], 'greeting', {}, { messages }).html).toBe('A[x]');
  });

  it('renders without a catalog using the plain VAT label', () => {
    const root = writeTemplates('{{> @partial-block}}', 'plain');
    const result = new EmailTemplateRendererService().render([root], 'greeting', {
      companyFrom: { name: 'Acme', lines: [], vatId: 'X1' },
    });

    expect(result.text).toContain('VAT: X1');
  });
});
