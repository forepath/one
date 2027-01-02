import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import {
  emailTemplateFileName,
  loadEmailLayoutPartial,
  loadEmailTemplate,
  resetEmailTemplateCacheForTests,
} from './email-template.loader';

describe('email-template.loader', () => {
  beforeEach(() => {
    resetEmailTemplateCacheForTests();
  });

  it('builds template file names', () => {
    expect(emailTemplateFileName('invoice-issued', 'html')).toBe('invoice-issued.template.html');
    expect(emailTemplateFileName('invoice-issued', 'text')).toBe('invoice-issued.template.txt');
  });

  it('caches loaded templates and layouts', () => {
    const roots = [path.resolve(__dirname, '../../../../areas/notification-delivery/backend/src/templates')];
    const first = loadEmailTemplate(roots, 'email-confirmation', 'html');
    const second = loadEmailTemplate(roots, 'email-confirmation', 'html');
    const layoutA = loadEmailLayoutPartial(roots);
    const layoutB = loadEmailLayoutPartial(roots);

    expect(second).toBe(first);
    expect(layoutB).toBe(layoutA);
  });

  it('resolves templates nested under a templates subdirectory', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'email-tpl-'));
    const nested = path.join(tmpRoot, 'templates');

    fs.mkdirSync(nested);
    fs.writeFileSync(path.join(nested, 'nested.template.txt'), 'nested-body', 'utf-8');

    try {
      expect(loadEmailTemplate([tmpRoot], 'nested', 'text')).toBe('nested-body');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('throws when template cannot be found', () => {
    expect(() => loadEmailTemplate(['/tmp/does-not-exist-email-templates'], 'missing', 'html')).toThrow(
      /Email template not found/,
    );
  });
});
