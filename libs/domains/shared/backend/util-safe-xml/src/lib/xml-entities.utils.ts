import { PREDEFINED_ENTITIES } from './constants/xml.constants';
import { createXmlError, truncateName } from './xml-error.utils';

/**
 * Decodes the five predefined entities and numeric character references. Any other entity reference throws.
 * `input`/`offset` are only used for error locators.
 */
export function decodeXmlEntities(raw: string, input = raw, offset = 0): string {
  let amp = raw.indexOf('&');

  if (amp === -1) {
    return raw;
  }

  let result = '';
  let last = 0;

  while (amp !== -1) {
    const semi = raw.indexOf(';', amp + 1);

    if (semi === -1 || semi - amp > 12) {
      throw createXmlError('Malformed entity reference', input, offset + amp);
    }

    const name = raw.slice(amp + 1, semi);
    let decoded: string;

    if (name.startsWith('#')) {
      decoded = decodeCharReference(name, input, offset + amp);
    } else {
      const predefined = PREDEFINED_ENTITIES[name];

      if (predefined === undefined) {
        throw createXmlError(`Undefined entity "&${truncateName(name)};"`, input, offset + amp);
      }

      decoded = predefined;
    }

    result += raw.slice(last, amp) + decoded;
    last = semi + 1;
    amp = raw.indexOf('&', last);
  }

  return result + raw.slice(last);
}

function decodeCharReference(name: string, input: string, offset: number): string {
  let codePoint: number;

  if (/^#[0-9]{1,7}$/.test(name)) {
    codePoint = Number(name.slice(1));
  } else if (/^#x[0-9a-fA-F]{1,6}$/.test(name)) {
    codePoint = parseInt(name.slice(2), 16);
  } else {
    throw createXmlError('Malformed character reference', input, offset);
  }

  const allowed =
    codePoint === 0x9 ||
    codePoint === 0xa ||
    codePoint === 0xd ||
    (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
    (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
    (codePoint >= 0x10000 && codePoint <= 0x10ffff);

  if (!allowed) {
    throw createXmlError('Character reference to an invalid character', input, offset);
  }

  return String.fromCodePoint(codePoint);
}
