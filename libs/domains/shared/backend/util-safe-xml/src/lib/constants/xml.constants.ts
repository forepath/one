import type { XmlParseLimits } from '../xml.types';

export const DEFAULT_XML_PARSE_LIMITS: XmlParseLimits = {
  maxDepth: 64,
  maxElements: 2_000_000,
  maxInputLength: 60 * 1024 * 1024,
};

/** Names that would change the prototype of an object. */
export const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
export const XML_NAMESPACE = 'http://www.w3.org/XML/1998/namespace';
export const PREDEFINED_ENTITIES: Record<string, string> = Object.assign(
  Object.create(null) as Record<string, string>,
  {
    lt: '<',
    gt: '>',
    amp: '&',
    quot: '"',
    apos: "'",
  },
);
