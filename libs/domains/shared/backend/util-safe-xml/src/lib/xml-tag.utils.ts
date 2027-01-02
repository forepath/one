import { FORBIDDEN_KEYS, XML_NAMESPACE } from './constants/xml.constants';
import { decodeXmlEntities } from './xml-entities.utils';
import { createXmlError, truncateName } from './xml-error.utils';
import type { XmlElement } from './xml.types';

/** Prefix → namespace URI in scope (`''` = default namespace). Shared between frames, copied on write. */
export type NamespaceScope = ReadonlyMap<string, string>;

export interface StartTag {
  qname: string;
  rawAttributes: Array<[string, string]>;
  prefixes?: Map<string, string>;
  selfClosing: boolean;
  end: number;
}

export function readStartTag(input: string, lt: number): StartTag {
  const len = input.length;
  let i = lt + 1;
  const nameStart = i;

  while (i < len && !isNameTerminator(input.charCodeAt(i))) {
    i += 1;
  }

  const qname = input.slice(nameStart, i);

  validateQName(qname, input, lt);

  const rawAttributes: Array<[string, string]> = [];
  let prefixes: Map<string, string> | undefined;
  let selfClosing = false;

  for (;;) {
    const before = i;

    i = skipWhitespace(input, i);

    if (i >= len) {
      throw createXmlError('Unterminated start tag', input, lt);
    }

    const ch = input[i];

    if (ch === '>') {
      i += 1;
      break;
    }

    if (ch === '/') {
      if (input[i + 1] !== '>') {
        throw createXmlError('Malformed empty-element tag', input, i);
      }

      selfClosing = true;
      i += 2;
      break;
    }

    if (i === before) {
      throw createXmlError('Attributes must be separated by whitespace', input, i);
    }

    const attrStart = i;

    while (i < len && !isNameTerminator(input.charCodeAt(i))) {
      i += 1;
    }

    const attrName = input.slice(attrStart, i);

    validateQName(attrName, input, attrStart);
    i = skipWhitespace(input, i);

    if (input[i] !== '=') {
      throw createXmlError(`Attribute "${truncateName(attrName)}" has no value`, input, attrStart);
    }

    i = skipWhitespace(input, i + 1);

    const quote = input[i];

    if (quote !== '"' && quote !== "'") {
      throw createXmlError('Attribute value must be quoted', input, i);
    }

    const close = input.indexOf(quote, i + 1);

    if (close === -1) {
      throw createXmlError('Unterminated attribute value', input, i);
    }

    const rawValue = input.slice(i + 1, close);

    if (rawValue.includes('<')) {
      throw createXmlError('Attribute values must not contain "<"', input, i);
    }

    const value = decodeXmlEntities(rawValue, input, i + 1).replace(/[\t\n\r]/g, ' ');

    if (attrName === 'xmlns' || attrName.startsWith('xmlns:')) {
      const prefix = attrName === 'xmlns' ? '' : attrName.slice(6);

      if (FORBIDDEN_KEYS.has(prefix)) {
        throw createXmlError('Forbidden namespace prefix', input, attrStart);
      }

      prefixes = prefixes ?? new Map<string, string>();
      prefixes.set(prefix, value);
    }

    rawAttributes.push([attrName, value]);
    i = close + 1;
  }

  return { qname, rawAttributes, prefixes, selfClosing, end: i };
}

export function buildElement(tag: StartTag, scope: NamespaceScope, input: string, offset: number): XmlElement {
  const attributes = Object.create(null) as Record<string, string>;

  for (const [qname, value] of tag.rawAttributes) {
    const isNamespaceDecl = qname === 'xmlns' || qname.startsWith('xmlns:');
    const key = isNamespaceDecl ? qname : localName(qname);

    if (FORBIDDEN_KEYS.has(key) || FORBIDDEN_KEYS.has(qname)) {
      throw createXmlError('Forbidden attribute name', input, offset);
    }

    if (Object.prototype.hasOwnProperty.call(attributes, key)) {
      throw createXmlError(`Duplicate attribute "${truncateName(key)}"`, input, offset);
    }

    attributes[key] = value;
  }

  const colon = tag.qname.indexOf(':');
  const prefix = colon === -1 ? '' : tag.qname.slice(0, colon);

  return {
    name: localName(tag.qname),
    namespace: resolveNamespace(prefix, scope),
    attributes,
    children: [],
    text: '',
  };
}

export function extendNamespaceScope(
  parent: NamespaceScope,
  declared: Map<string, string> | undefined,
): NamespaceScope {
  if (!declared) {
    return parent;
  }

  const scope = new Map<string, string>(parent);

  declared.forEach((uri, prefix) => scope.set(prefix, uri));

  return scope;
}

function resolveNamespace(prefix: string, scope: NamespaceScope): string {
  if (prefix === 'xml') {
    return XML_NAMESPACE;
  }

  return scope.get(prefix) ?? '';
}

function localName(qname: string): string {
  const colon = qname.indexOf(':');

  return colon === -1 ? qname : qname.slice(colon + 1);
}

function validateQName(qname: string, input: string, offset: number): void {
  if (qname.length === 0) {
    throw createXmlError('Missing element or attribute name', input, offset);
  }

  const first = qname.charCodeAt(0);

  // Names must not start with a digit, '-', '.' or ':'.
  if ((first >= 0x30 && first <= 0x39) || first === 0x2d || first === 0x2e || first === 0x3a) {
    throw createXmlError(`Invalid name "${truncateName(qname)}"`, input, offset);
  }

  const colon = qname.indexOf(':');

  if (colon !== -1 && (colon === qname.length - 1 || qname.indexOf(':', colon + 1) !== -1)) {
    throw createXmlError(`Invalid qualified name "${truncateName(qname)}"`, input, offset);
  }

  for (let i = 0; i < qname.length; i += 1) {
    const code = qname.charCodeAt(i);

    if (code === 0x26 || code === 0x3b || code === 0x21 || code === 0x3f || code < 0x20) {
      throw createXmlError(`Invalid name "${truncateName(qname)}"`, input, offset);
    }
  }
}

function isNameTerminator(code: number): boolean {
  return (
    code === 0x20 || // space
    code === 0x09 ||
    code === 0x0a ||
    code === 0x0d ||
    code === 0x2f || // /
    code === 0x3e || // >
    code === 0x3d || // =
    code === 0x3c || // <
    code === 0x22 || // "
    code === 0x27 // '
  );
}

function skipWhitespace(input: string, start: number): number {
  let i = start;

  while (i < input.length) {
    const code = input.charCodeAt(i);

    if (code !== 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) {
      break;
    }

    i += 1;
  }

  return i;
}
