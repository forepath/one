import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, type PDFObject } from 'pdf-lib';

/** Bytes reserved for the CMS signature in `/Contents` (hex doubles it); enough for an ECDSA chain of 3 certificates. */
export const DEFAULT_SIGNATURE_CONTENTS_BYTES = 12_288;

const BYTE_RANGE_PLACEHOLDER = '0 0000000000 0000000000 0000000000';
const ASCII = 'latin1';

/** Signature dictionary values (shown by PDF readers in the signature panel). */
export interface PdfSignatureInfo {
  /** Unique form field name of the signature (e.g. `Seal-1`, `Signer-2`). */
  fieldName: string;
  /** Signer name (`/Name`). */
  name?: string;
  reason?: string;
  location?: string;
  contactInfo?: string;
  signingTime: Date;
}

/** Produces the CMS (DER) for the bytes covered by the signature's ByteRange. */
export type PdfCmsSigner = (signedBytes: Buffer) => Promise<Buffer>;

/** A signature found in a PDF. */
export interface ExtractedPdfSignature {
  byteRange: [number, number, number, number];
  /** DER of the CMS (trailing zero padding removed). */
  cms: Buffer;
  /** Bytes covered by the ByteRange. */
  signedBytes: Buffer;
  /** The signature covers the file up to its end (no later revision). */
  coversWholeFile: boolean;
  name?: string;
  reason?: string;
  location?: string;
  signingTime?: Date;
  subFilter?: string;
}

/** The file contains at least one PDF signature. */
export function hasPdfSignatures(pdf: Uint8Array): boolean {
  return Buffer.from(pdf).includes('/ByteRange', 0, ASCII);
}

/**
 * Rewrites a PDF with a classic cross-reference table (no object / xref streams), so signatures can be appended as
 * incremental updates. Only for files without signatures: rewriting invalidates existing ones.
 */
export async function normalizePdfForSigning(pdf: Uint8Array): Promise<Buffer> {
  const document = await PDFDocument.load(pdf, { updateMetadata: false });

  return Buffer.from(
    await document.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false }),
  );
}

function pdfDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');

  return `D:${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(
    date.getUTCHours(),
  )}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

function parsePdfDate(value: string | undefined): Date | undefined {
  const match = value?.match(/^D:(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/);

  if (!match) {
    return undefined;
  }

  const [, y, mo, d, h, mi, s] = match;

  return new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)));
}

function textValue(value: string): string {
  return PDFHexString.fromText(value).toString();
}

function lastStartXref(pdf: Buffer): number {
  const index = pdf.lastIndexOf('startxref', undefined, ASCII);

  if (index < 0) {
    throw new Error('PDF has no startxref');
  }

  const match = pdf
    .subarray(index + 'startxref'.length, index + 'startxref'.length + 32)
    .toString(ASCII)
    .match(/\s*(\d+)/);

  if (!match) {
    throw new Error('PDF has an invalid startxref');
  }

  return Number(match[1]);
}

function assertClassicXref(pdf: Buffer, offset: number): void {
  if (
    !pdf
      .subarray(offset, offset + 4)
      .toString(ASCII)
      .startsWith('xref')
  ) {
    throw new Error('PDF uses cross-reference streams; it must be normalized before signing');
  }
}

function serializeObject(ref: PDFRef, body: string): string {
  return `${ref.objectNumber} ${ref.generationNumber} obj\n${body}\nendobj\n`;
}

function xrefSection(entries: Array<{ ref: PDFRef; offset: number }>): string {
  const sorted = [...entries].sort((a, b) => a.ref.objectNumber - b.ref.objectNumber);
  const lines: string[] = ['xref'];
  let index = 0;

  while (index < sorted.length) {
    let end = index;

    while (end + 1 < sorted.length && sorted[end + 1].ref.objectNumber === sorted[end].ref.objectNumber + 1) {
      end += 1;
    }

    lines.push(`${sorted[index].ref.objectNumber} ${end - index + 1}`);

    for (let i = index; i <= end; i += 1) {
      lines.push(
        `${String(sorted[i].offset).padStart(10, '0')} ${String(sorted[i].ref.generationNumber).padStart(5, '0')} n\r`,
      );
    }

    index = end + 1;
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Appends a PAdES signature (`ETSI.CAdES.detached`) to a PDF as an incremental update: an invisible signature field
 * on the first page, the signature dictionary with a reserved `/Contents`, then the CMS over the ByteRange. Earlier
 * signatures stay valid. A PDF without signatures is normalized first (classic xref).
 */
export async function appendPdfSignature(
  pdf: Uint8Array,
  info: PdfSignatureInfo,
  signer: PdfCmsSigner,
  contentsBytes = DEFAULT_SIGNATURE_CONTENTS_BYTES,
): Promise<Buffer> {
  let base: Buffer = Buffer.from(pdf);

  if (!hasPdfSignatures(base)) {
    base = await normalizePdfForSigning(base);
  }

  const previousXref = lastStartXref(base);

  assertClassicXref(base, previousXref);

  const document = await PDFDocument.load(base, { updateMetadata: false });
  const context = document.context;
  const trailer = context.trailerInfo;

  if (trailer.Encrypt) {
    throw new Error('Encrypted PDFs cannot be signed');
  }

  const changed = new Map<number, { ref: PDFRef; body: string }>();
  const page = document.getPage(0);
  const sigRef = context.nextRef();
  const widgetRef = context.nextRef();
  const sigBody = [
    '<<',
    '/Type /Sig',
    '/Filter /Adobe.PPKLite',
    '/SubFilter /ETSI.CAdES.detached',
    `/ByteRange [${BYTE_RANGE_PLACEHOLDER}]`,
    `/Contents <${'0'.repeat(contentsBytes * 2)}>`,
    `/M (${pdfDate(info.signingTime)})`,
    ...(info.name ? [`/Name ${textValue(info.name)}`] : []),
    ...(info.reason ? [`/Reason ${textValue(info.reason)}`] : []),
    ...(info.location ? [`/Location ${textValue(info.location)}`] : []),
    ...(info.contactInfo ? [`/ContactInfo ${textValue(info.contactInfo)}`] : []),
    '>>',
  ].join('\n');

  changed.set(sigRef.objectNumber, { ref: sigRef, body: sigBody });

  const widget = context.obj({
    Type: 'Annot',
    Subtype: 'Widget',
    FT: 'Sig',
    Rect: [0, 0, 0, 0],
    F: 132,
    T: PDFHexString.fromText(info.fieldName),
    V: sigRef,
    P: page.ref,
  });

  changed.set(widgetRef.objectNumber, { ref: widgetRef, body: widget.toString() });

  // Page annotations: an indirect array is rewritten as itself, a direct one with the page.
  const annots = page.node.get(PDFName.of('Annots'));

  if (annots instanceof PDFRef) {
    const array = context.lookup(annots, PDFArray);

    array.push(widgetRef);
    changed.set(annots.objectNumber, { ref: annots, body: array.toString() });
  } else {
    if (annots instanceof PDFArray) {
      annots.push(widgetRef);
    } else {
      page.node.set(PDFName.of('Annots'), context.obj([widgetRef]));
    }

    changed.set(page.ref.objectNumber, { ref: page.ref, body: page.node.toString() });
  }

  // AcroForm with the new field and SigFlags 3 (signatures exist, append only).
  const catalogRef = trailer.Root as PDFRef;
  const catalog = context.lookup(catalogRef, PDFDict);
  const acroFormEntry = catalog.get(PDFName.of('AcroForm'));
  let acroForm: PDFDict;
  let acroFormRef: PDFRef;

  if (acroFormEntry instanceof PDFRef) {
    acroFormRef = acroFormEntry;
    acroForm = context.lookup(acroFormEntry, PDFDict);
  } else {
    acroFormRef = context.nextRef();
    acroForm = acroFormEntry instanceof PDFDict ? acroFormEntry : context.obj({ Fields: [] });
    catalog.set(PDFName.of('AcroForm'), acroFormRef);
    changed.set(catalogRef.objectNumber, { ref: catalogRef, body: catalog.toString() });
  }

  const fields = acroForm.get(PDFName.of('Fields'));

  if (fields instanceof PDFRef) {
    const array = context.lookup(fields, PDFArray);

    array.push(widgetRef);
    changed.set(fields.objectNumber, { ref: fields, body: array.toString() });
  } else if (fields instanceof PDFArray) {
    fields.push(widgetRef);
  } else {
    acroForm.set(PDFName.of('Fields'), context.obj([widgetRef]));
  }

  acroForm.set(PDFName.of('SigFlags'), PDFNumber.of(3));
  changed.set(acroFormRef.objectNumber, { ref: acroFormRef, body: acroForm.toString() });

  // Incremental update: changed objects, xref section, trailer.
  const prefix = base[base.length - 1] === 0x0a ? base : Buffer.concat([base, Buffer.from('\n', ASCII)]);
  const parts: Buffer[] = [prefix];
  let offset = prefix.length;
  const entries: Array<{ ref: PDFRef; offset: number }> = [];
  let sigOffset = -1;

  for (const { ref, body } of changed.values()) {
    const chunk = Buffer.from(serializeObject(ref, body), ASCII);

    if (ref === sigRef) {
      sigOffset = offset;
    }

    entries.push({ ref, offset });
    parts.push(chunk);
    offset += chunk.length;
  }

  const trailerEntries = [
    `/Size ${context.largestObjectNumber + 1}`,
    `/Root ${catalogRef.toString()}`,
    ...(trailer.Info ? [`/Info ${(trailer.Info as PDFObject).toString()}`] : []),
    ...(trailer.ID ? [`/ID ${(trailer.ID as PDFObject).toString()}`] : []),
    `/Prev ${previousXref}`,
  ];

  parts.push(
    Buffer.from(
      `${xrefSection(entries)}trailer\n<<\n${trailerEntries.join('\n')}\n>>\nstartxref\n${offset}\n%%EOF\n`,
      ASCII,
    ),
  );

  const output = Buffer.concat(parts);

  return await fillSignature(output, sigOffset, signer, contentsBytes);
}

async function fillSignature(
  output: Buffer,
  sigOffset: number,
  signer: PdfCmsSigner,
  contentsBytes: number,
): Promise<Buffer> {
  const byteRangeIndex = output.indexOf(`/ByteRange [${BYTE_RANGE_PLACEHOLDER}]`, sigOffset, ASCII);
  const contentsStart = output.indexOf('/Contents <', sigOffset, ASCII) + '/Contents '.length;
  const contentsEnd = contentsStart + contentsBytes * 2 + 2;

  if (byteRangeIndex < 0 || contentsStart < '/Contents '.length || output[contentsEnd - 1] !== 0x3e) {
    throw new Error('Signature placeholder not found');
  }

  const byteRange = `0 ${contentsStart} ${contentsEnd} ${output.length - contentsEnd}`;

  if (byteRange.length > BYTE_RANGE_PLACEHOLDER.length) {
    throw new Error('PDF too large for the ByteRange placeholder');
  }

  output.write(byteRange.padEnd(BYTE_RANGE_PLACEHOLDER.length, ' '), byteRangeIndex + '/ByteRange ['.length, ASCII);

  const signedBytes = Buffer.concat([output.subarray(0, contentsStart), output.subarray(contentsEnd)]);
  const cms = await signer(signedBytes);
  const hex = cms.toString('hex').toUpperCase();

  if (hex.length > contentsBytes * 2) {
    throw new Error(`Signature (${cms.length} bytes) exceeds the reserved ${contentsBytes} bytes`);
  }

  output.write(hex.padEnd(contentsBytes * 2, '0'), contentsStart + 1, ASCII);

  return output;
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
