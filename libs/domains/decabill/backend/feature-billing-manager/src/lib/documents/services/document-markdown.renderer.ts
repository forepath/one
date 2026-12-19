import { randomBytes } from 'node:crypto';

import { Marked, type Tokens } from 'marked';

import type { InlineFieldToken } from '../utils/document-definition.types';
import { isDocumentFieldType, replaceVariableTokens } from '../utils/document-tokens.util';

/** `[[type:role:id]]` (optional fields end with `?`), same syntax as document-tokens.util. */
const FIELD_TOKEN = /\[\[([a-z]+):([a-z][a-z0-9_]{0,31}):([A-Za-z0-9_-]{1,40})(\?)?\]\]/g;
const ALLOWED_LINK = /^(https?:\/\/|mailto:)/i;

/**
 * Host of the internal field anchors: field boxes are rendered as links to this host so the measured link annotations
 * of the PDF give their exact page areas. Content links to this host are never rendered (they could fake a field).
 */
export const DOCUMENT_FIELD_ANCHOR_HOST = 'doc-field.invalid';
export const DOCUMENT_FIELD_ANCHOR_PREFIX = `https://${DOCUMENT_FIELD_ANCHOR_HOST}/`;

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

/** Href of the anchor of a field box (`https://doc-field.invalid/<id>`). */
export function fieldAnchorHref(fieldId: string): string {
  return `${DOCUMENT_FIELD_ANCHOR_PREFIX}${encodeURIComponent(fieldId)}`;
}

/** Field id of an anchor href, `null` for other links. */
export function fieldIdFromAnchorHref(href: string): string | null {
  if (!href.startsWith(DOCUMENT_FIELD_ANCHOR_PREFIX)) {
    return null;
  }

  try {
    const id = decodeURIComponent(href.slice(DOCUMENT_FIELD_ANCHOR_PREFIX.length));

    return id.length > 0 && id.length <= 120 ? id : null;
  } catch {
    return null;
  }
}

/** Only absolute http(s) and mailto links, never to the internal field anchor host. */
export function isAllowedContentLink(href: string | null | undefined): href is string {
  const trimmed = (href ?? '').trim();

  if (!ALLOWED_LINK.test(trimmed) || [...trimmed].some((char) => char.charCodeAt(0) <= 0x20 || /\s/.test(char))) {
    return false;
  }

  if (/^mailto:/i.test(trimmed)) {
    return true;
  }

  try {
    const url = new URL(trimmed);

    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      !url.hostname.toLowerCase().endsWith('.invalid') &&
      url.hostname.toLowerCase() !== 'invalid'
    );
  } catch {
    return false;
  }
}

export interface DocumentMarkdownRenderOptions {
  /** HTML of an inline field box (must escape everything it prints). */
  renderField: (token: InlineFieldToken) => string;
  /** HTML of a variable (specimens: `[customer.company]` placeholders); absent = variables stay literal text. */
  renderVariable?: (name: string) => string;
}

/**
 * Markdown -> safe HTML for document content. Raw HTML is never passed through (it is printed as escaped text),
 * images are dropped (their alt text stays), links are kept only for http(s) / mailto. Field tokens become the boxes
 * of `renderField`; they are swapped for random placeholders before parsing so markdown cannot alter them.
 */
export function renderDocumentMarkdown(markdown: string, options: DocumentMarkdownRenderOptions): string {
  const nonce = randomBytes(6).toString('hex');
  const replacements: string[] = [];
  const placeholder = (html: string): string => {
    replacements.push(html);

    return `zq${nonce}x${replacements.length - 1}qz`;
  };
  let source = markdown.replace(FIELD_TOKEN, (token, type: string, role: string, id: string, optional?: string) =>
    isDocumentFieldType(type) ? placeholder(options.renderField({ type, role, id, required: !optional })) : token,
  );

  if (options.renderVariable) {
    const renderVariable = options.renderVariable;

    source = replaceVariableTokens(source, (name) => placeholder(renderVariable(name)));
  }

  const parser = new Marked({ gfm: true, breaks: false, async: false });

  parser.use({
    renderer: {
      html({ text }: Tokens.HTML | Tokens.Tag): string {
        return escapeHtml(text);
      },
      link(this: { parser: { parseInline: (tokens: Tokens.Link['tokens']) => string } }, token: Tokens.Link): string {
        const text = this.parser.parseInline(token.tokens);

        if (!isAllowedContentLink(token.href)) {
          return text;
        }

        const title = token.title ? ` title="${escapeHtml(token.title)}"` : '';

        return `<a href="${escapeHtml(token.href.trim())}"${title}>${text}</a>`;
      },
      image({ text }: Tokens.Image): string {
        return escapeHtml(text ?? '');
      },
    },
  });

  const html = parser.parse(source) as string;

  return html.replace(/zq([0-9a-f]{12})x(\d+)qz/g, (match, found: string, index: string) =>
    found === nonce ? (replacements[Number(index)] ?? '') : match,
  );
}
