import { PDFHexString } from 'pdf-lib';

import type { ExtractedPdfSignature } from '../types/pdf-signature.types';

const ASCII = 'latin1';

/** The file contains at least one PDF signature. */
export function hasPdfSignatures(pdf: Uint8Array): boolean {
  return Buffer.from(pdf).includes('/ByteRange', 0, ASCII);
}

function parsePdfDate(value: string | undefined): Date | undefined {
  const match = value?.match(/^D:(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/);

  if (!match) {
    return undefined;
  }

  const [, y, mo, d, h, mi, s] = match;

  return new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)));
}

function decodePdfText(raw: string | undefined): string | undefined {
  if (raw === undefined) {
    return undefined;
  }

  if (raw.startsWith('<')) {
    return PDFHexString.of(raw.slice(1, -1)).decodeText();
  }

  return raw.slice(1, -1).replace(/\\([()\\])/g, '$1');
}

const PDF_WHITESPACE = /\s/;
const HEX_STRING_CHAR = /[0-9A-Fa-f\s]/;

/** A hex string `<...>` starting at `start` (hex digits and whitespace only), or undefined. */
function hexStringAt(text: string, start: number): string | undefined {
  for (let index = start + 1; index < text.length; index++) {
    if (text[index] === '>') return text.slice(start, index + 1);

    if (!HEX_STRING_CHAR.test(text[index])) return undefined;
  }

  return undefined;
}

/** A literal string `(...)` starting at `start` (backslash escapes, no nesting), or undefined. */
function literalStringAt(text: string, start: number): string | undefined {
  for (let index = start + 1; index < text.length; index++) {
    if (text[index] === '\\') index++;
    else if (text[index] === ')') return text.slice(start, index + 1);
  }

  return undefined;
}

/** The raw string value of `/key` in a dictionary text (first occurrence followed by a hex or literal string). */
function dictValue(dictText: string, key: string): string | undefined {
  const name = `/${key}`;

  for (let at = dictText.indexOf(name); at >= 0; at = dictText.indexOf(name, at + 1)) {
    let index = at + name.length;

    while (index < dictText.length && PDF_WHITESPACE.test(dictText[index])) index++;

    const value =
      dictText[index] === '<'
        ? hexStringAt(dictText, index)
        : dictText[index] === '('
          ? literalStringAt(dictText, index)
          : undefined;

    if (value !== undefined) return value;
  }

  return undefined;
}

/** Total length of the DER element at the start of `der` (definite lengths only), or null. */
function derLength(der: Buffer): number | null {
  if (der.length < 2) {
    return null;
  }

  const first = der[1];

  if (first < 0x80) {
    return 2 + first;
  }

  const count = first & 0x7f;

  if (count === 0 || count > 4 || der.length < 2 + count) {
    return null;
  }

  let length = 0;

  for (let i = 0; i < count; i += 1) {
    length = length * 256 + der[2 + i];
  }

  return 2 + count + length;
}

const PDF_TRAILING_CHAR = /[\s\0]/;

/**
 * Length of `text` without trailing whitespace / NUL padding. A loop instead of `/[\s\0]+$/`, which backtracks
 * quadratically on untrusted input with many such characters (uploaded PDFs).
 */
export function lengthWithoutTrailingWhitespace(text: string): number {
  let end = text.length;

  while (end > 0 && PDF_TRAILING_CHAR.test(text[end - 1])) {
    end--;
  }

  return end;
}

/** All signatures of a PDF in file order, with the bytes each one covers. */
export function extractPdfSignatures(pdf: Uint8Array): ExtractedPdfSignature[] {
  const file = Buffer.from(pdf);
  const text = file.toString(ASCII);
  const effectiveLength = lengthWithoutTrailingWhitespace(text);
  const signatures: ExtractedPdfSignature[] = [];
  const pattern = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;

  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const byteRange = match.slice(1, 5).map(Number) as [number, number, number, number];
    const [start1, length1, start2, length2] = byteRange;

    if (start1 !== 0 || start2 <= length1 || start2 + length2 > file.length) {
      continue;
    }

    const padded = Buffer.from(text.slice(length1 + 1, start2 - 1).replace(/\s+/g, ''), 'hex');
    const cms = padded.subarray(0, derLength(padded) ?? padded.length);
    const dictStart = text.lastIndexOf('<<', match.index);
    const dictEnd = text.indexOf('>>', start2);
    const dictText = text.slice(dictStart, length1) + text.slice(start2, dictEnd);

    signatures.push({
      byteRange,
      cms,
      signedBytes: Buffer.concat([file.subarray(0, length1), file.subarray(start2, start2 + length2)]),
      coversWholeFile: start2 + length2 >= effectiveLength,
      name: decodePdfText(dictValue(dictText, 'Name')),
      reason: decodePdfText(dictValue(dictText, 'Reason')),
      location: decodePdfText(dictValue(dictText, 'Location')),
      signingTime: parsePdfDate(decodePdfText(dictValue(dictText, 'M'))),
      subFilter: dictText.match(/\/SubFilter\s*\/([\w.]+)/)?.[1],
    });
  }

  return signatures;
}
