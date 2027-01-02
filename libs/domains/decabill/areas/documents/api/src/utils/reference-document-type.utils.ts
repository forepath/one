const SIGNATURES: readonly (readonly [contentType: string, bytes: readonly number[]])[] = [
  ['image/jpeg', [0xff, 0xd8, 0xff]],
  ['image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ['application/pdf', [0x25, 0x50, 0x44, 0x46, 0x2d]],
];
const BYTE_ORDER_MARK = [0xef, 0xbb, 0xbf];
const XML_START = [0x3c, 0x3f, 0x78, 0x6d, 0x6c];
const WHITESPACE = [0x20, 0x09, 0x0a, 0x0d];
const MAX_LEADING_WHITESPACE = 64;
const hasBytes = (content: Uint8Array, bytes: readonly number[], offset = 0): boolean =>
  bytes.every((byte, index) => content[offset + index] === byte);

/** PDF, PNG, JPEG or XML with a declaration, read from the content. `null` for everything else. */
export function findReferenceDocumentType(content: Uint8Array): string | null {
  const known = SIGNATURES.find(([, bytes]) => hasBytes(content, bytes));

  if (known) return known[0];

  let start = hasBytes(content, BYTE_ORDER_MARK) ? BYTE_ORDER_MARK.length : 0;

  while (start < content.length && start < MAX_LEADING_WHITESPACE && WHITESPACE.includes(content[start])) start += 1;

  return hasBytes(content, XML_START, start) ? 'application/xml' : null;
}
