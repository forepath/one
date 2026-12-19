import { DocumentFieldType } from '../constants/document.constants';

import {
  fieldAnchorHref,
  fieldIdFromAnchorHref,
  isAllowedContentLink,
  renderDocumentMarkdown,
} from './document-markdown.renderer';

const renderField = (token: { type: string; id: string; required: boolean }) =>
  `<a class="doc-field doc-field--${token.type}" href="${fieldAnchorHref(token.id)}"></a>`;

describe('renderDocumentMarkdown', () => {
  it('renders markdown formatting', () => {
    const html = renderDocumentMarkdown('# Title\n\nSome **bold** and _em_ text.\n\n- a\n- b', { renderField });

    expect(html).toContain('<h1>Title</h1>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<em>em</em>');
    expect(html).toContain('<li>a</li>');
  });

  it('never passes raw HTML through (block and inline)', () => {
    const html = renderDocumentMarkdown(
      '<script>alert(1)</script>\n\nText <img src=x onerror=alert(1)> and <b>bold</b>\n\n<iframe src="https://evil"></iframe>',
      { renderField },
    );

    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img/i);
    expect(html).not.toMatch(/<iframe/i);
    expect(html).not.toMatch(/<b>/);
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;b&gt;bold&lt;/b&gt;');
  });

  it('keeps only http(s) and mailto links', () => {
    const html = renderDocumentMarkdown(
      '[ok](https://example.com) [mail](mailto:a@example.com) [js](javascript:alert(1)) [data](data:text/html,x) [rel](/admin) <https://auto.example.com>',
      { renderField },
    );

    expect(html).toContain('<a href="https://example.com">ok</a>');
    expect(html).toContain('<a href="mailto:a@example.com">mail</a>');
    expect(html).not.toMatch(/javascript:/i);
    expect(html).not.toMatch(/href="data:/i);
    expect(html).not.toContain('href="/admin"');
    expect(html).toContain('js');
    expect(html).toContain('<a href="https://auto.example.com">');
  });

  it('drops images (alt text only)', () => {
    const html = renderDocumentMarkdown('![logo <x>](https://example.com/a.png)', { renderField });

    expect(html).not.toMatch(/<img/i);
    expect(html).toContain('logo');
  });

  it('never renders content links to the field anchor host (cannot fake field areas)', () => {
    const html = renderDocumentMarkdown(`[fake](${fieldAnchorHref('sig_x_client')}) https://doc-field.invalid/abc`, {
      renderField,
    });

    expect(html).not.toContain('href="https://doc-field.invalid');
  });

  it('turns field tokens into boxes and keeps unknown types as text', () => {
    const fields: Array<{ type: string; role: string; id: string; required: boolean }> = [];
    const html = renderDocumentMarkdown(
      'Sign here [[signature:client:f1]] and **[[text:client:f_2?]]** [[foo:client:x]]',
      {
        renderField: (token) => {
          fields.push(token);

          return renderField(token);
        },
      },
    );

    expect(fields).toEqual([
      { type: DocumentFieldType.SIGNATURE, role: 'client', id: 'f1', required: true },
      { type: DocumentFieldType.TEXT, role: 'client', id: 'f_2', required: false },
    ]);
    expect(html).toContain(`href="${fieldAnchorHref('f1')}"`);
    expect(html).toContain(
      `<strong><a class="doc-field doc-field--text" href="${fieldAnchorHref('f_2')}"></a></strong>`,
    );
    expect(html).toContain('[[foo:client:x]]');
  });

  it('keeps variables literal unless a variable renderer is given (specimens)', () => {
    expect(renderDocumentMarkdown('Hello {{customer.company}}', { renderField })).toContain('{{customer.company}}');
    expect(
      renderDocumentMarkdown('Hello {{customer.company}}', {
        renderField,
        renderVariable: (name) => `<span class="doc-variable">[${name}]</span>`,
      }),
    ).toContain('<span class="doc-variable">[customer.company]</span>');
  });

  it('keeps escaped variable values literal (no injected markup or tokens)', () => {
    // substituteVariables escapes markdown control characters in values.
    const html = renderDocumentMarkdown('Name: ACME \\<script\\> \\[\\[signature:client:x\\]\\]', { renderField });

    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('doc-field');
  });
});

describe('field anchors and links', () => {
  it('round-trips field ids', () => {
    expect(fieldIdFromAnchorHref(fieldAnchorHref('sig_b1_client'))).toBe('sig_b1_client');
    expect(fieldIdFromAnchorHref('https://example.com/x')).toBeNull();
    expect(fieldIdFromAnchorHref('https://doc-field.invalid/')).toBeNull();
  });

  it('allows only absolute http(s) / mailto links', () => {
    expect(isAllowedContentLink('https://example.com')).toBe(true);
    expect(isAllowedContentLink('HTTP://example.com/a?b=c')).toBe(true);
    expect(isAllowedContentLink('mailto:x@example.com')).toBe(true);
    expect(isAllowedContentLink('javascript:alert(1)')).toBe(false);
    expect(isAllowedContentLink('//example.com')).toBe(false);
    expect(isAllowedContentLink('https://doc-field.invalid/a')).toBe(false);
    expect(isAllowedContentLink('https://exa mple.com')).toBe(false);
    expect(isAllowedContentLink(undefined)).toBe(false);
  });
});
