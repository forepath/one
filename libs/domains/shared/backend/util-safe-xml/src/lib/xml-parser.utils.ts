import { DEFAULT_XML_PARSE_LIMITS } from './constants/xml.constants';
import { decodeXmlEntities } from './xml-entities.utils';
import { createXmlError, truncateName } from './xml-error.utils';
import { XmlParseError } from './xml-parse.error';
import { buildElement, extendNamespaceScope, type NamespaceScope, readStartTag } from './xml-tag.utils';
import type { XmlElement, XmlParseLimits } from './xml.types';

const EMPTY_SCOPE: NamespaceScope = new Map<string, string>();

interface Frame {
  element: XmlElement;
  qname: string;
  scope: NamespaceScope;
  textParts: string[];
}

/**
 * Parses an XML document and returns its root element. Throws `XmlParseError` on any violation.
 *
 * - No DTD support at all: any `<!DOCTYPE` or `<!ENTITY` is rejected (XXE, billion laughs).
 * - Only the five predefined entities and numeric character references are decoded.
 * - Comments and processing instructions are skipped; CDATA content is kept as text.
 * - Iterative (no recursion) with limits on input size, depth and element count.
 */
export function parseXml(input: string, limits: Partial<XmlParseLimits> = {}): XmlElement {
  const cfg: XmlParseLimits = { ...DEFAULT_XML_PARSE_LIMITS, ...limits };

  if (input.length > cfg.maxInputLength) {
    throw new XmlParseError('XML document exceeds the maximum size');
  }

  if (/<!\s*(?:DOCTYPE|ENTITY)/i.test(input)) {
    throw new XmlParseError('XML document type declarations and entity definitions are not allowed');
  }

  const len = input.length;
  const stack: Frame[] = [];
  let root: XmlElement | undefined;
  let elementCount = 0;
  let pos = input.charCodeAt(0) === 0xfeff ? 1 : 0;

  while (pos < len) {
    const lt = input.indexOf('<', pos);
    const textEnd = lt === -1 ? len : lt;

    if (textEnd > pos) {
      const raw = input.slice(pos, textEnd);
      const top = stack[stack.length - 1];

      if (top) {
        top.textParts.push(decodeXmlEntities(raw, input, pos));
      } else if (raw.trim() !== '') {
        throw createXmlError('Text outside of the root element', input, pos);
      }
    }

    if (lt === -1) {
      break;
    }

    if (input.startsWith('<?', lt)) {
      pos = skipPast(input, '?>', lt + 2, 'processing instruction');
      continue;
    }

    if (input.startsWith('<!--', lt)) {
      pos = skipPast(input, '-->', lt + 4, 'comment');
      continue;
    }

    if (input.startsWith('<![CDATA[', lt)) {
      const end = input.indexOf(']]>', lt + 9);

      if (end === -1) {
        throw createXmlError('Unterminated CDATA section', input, lt);
      }

      const top = stack[stack.length - 1];

      if (!top) {
        throw createXmlError('CDATA outside of the root element', input, lt);
      }

      top.textParts.push(input.slice(lt + 9, end));
      pos = end + 3;
      continue;
    }

    if (input.startsWith('<!', lt)) {
      throw createXmlError('Unsupported markup declaration', input, lt);
    }

    if (input.startsWith('</', lt)) {
      const gt = input.indexOf('>', lt + 2);

      if (gt === -1) {
        throw createXmlError('Unterminated end tag', input, lt);
      }

      const qname = input.slice(lt + 2, gt).trim();
      const frame = stack.pop();

      if (!frame || frame.qname !== qname) {
        throw createXmlError(`Unexpected end tag </${truncateName(qname)}>`, input, lt);
      }

      frame.element.text = frame.textParts.join('');
      pos = gt + 1;
      continue;
    }

    const tag = readStartTag(input, lt);

    elementCount += 1;

    if (elementCount > cfg.maxElements) {
      throw createXmlError('XML document has too many elements', input, lt);
    }

    if (stack.length + 1 > cfg.maxDepth) {
      throw createXmlError('XML document is nested too deeply', input, lt);
    }

    const parent = stack[stack.length - 1];
    const scope = extendNamespaceScope(parent?.scope ?? EMPTY_SCOPE, tag.prefixes);
    const element = buildElement(tag, scope, input, lt);

    if (parent) {
      parent.element.children.push(element);
    } else if (root) {
      throw createXmlError('XML document has more than one root element', input, lt);
    } else {
      root = element;
    }

    if (!tag.selfClosing) {
      stack.push({ element, qname: tag.qname, scope, textParts: [] });
    }

    pos = tag.end;
  }

  if (stack.length > 0) {
    throw new XmlParseError(`Unclosed element <${truncateName(stack[stack.length - 1].qname)}>`);
  }

  if (!root) {
    throw new XmlParseError('XML document has no root element');
  }

  return root;
}

function skipPast(input: string, terminator: string, from: number, what: string): number {
  const end = input.indexOf(terminator, from);

  if (end === -1) {
    throw createXmlError(`Unterminated ${what}`, input, from);
  }

  return end + terminator.length;
}
