import type { PdfSignatureInfo } from '@decabill/signing-api';
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, type PDFObject } from 'pdf-lib';

import { DEFAULT_SIGNATURE_CONTENTS_BYTES } from '../constants/signing.constants';
import type { PdfCmsSigner } from '../types/pdf-signature.types';

import { hasPdfSignatures } from './pdf-signature-reader.utils';

const BYTE_RANGE_PLACEHOLDER = '0 0000000000 0000000000 0000000000';
const ASCII = 'latin1';

/** Objects of the next revision, by object number. */
type ChangedObjects = Map<number, { ref: PDFRef; body: string }>;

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
  const pad = (value: number): string => String(value).padStart(2, '0');

  return `D:${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(
    date.getUTCHours(),
  )}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

function textValue(value: string): string {
  return PDFHexString.fromText(value).toString();
}

function lastStartXref(pdf: Buffer): number {
  const index = pdf.lastIndexOf('startxref', pdf.length, ASCII);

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

function signatureDictionary(info: PdfSignatureInfo, contentsBytes: number): string {
  return [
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
}

/** Page annotations: an indirect array is rewritten as itself, a direct one with the page. */
function addToPage(document: PDFDocument, widgetRef: PDFRef, changed: ChangedObjects): void {
  const { context } = document;
  const page = document.getPage(0);
  const annots = page.node.get(PDFName.of('Annots'));

  if (annots instanceof PDFRef) {
    const array = context.lookup(annots, PDFArray);

    array.push(widgetRef);
    changed.set(annots.objectNumber, { ref: annots, body: array.toString() });

    return;
  }

  if (annots instanceof PDFArray) {
    annots.push(widgetRef);
  } else {
    page.node.set(PDFName.of('Annots'), context.obj([widgetRef]));
  }

  changed.set(page.ref.objectNumber, { ref: page.ref, body: page.node.toString() });
}

/** AcroForm with the new field and SigFlags 3 (signatures exist, append only). */
function addToForm({ context }: PDFDocument, widgetRef: PDFRef, changed: ChangedObjects): void {
  const catalogRef = context.trailerInfo.Root as PDFRef;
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
}

/** Incremental update: changed objects, xref section, trailer. Also says where `signatureRef` starts. */
function appendObjects(
  base: Buffer,
  { context }: PDFDocument,
  changed: ChangedObjects,
  signatureRef: PDFRef,
  previousXref: number,
): { output: Buffer; signatureOffset: number } {
  const trailer = context.trailerInfo;
  const prefix = base[base.length - 1] === 0x0a ? base : Buffer.concat([base, Buffer.from('\n', ASCII)]);
  const parts: Buffer[] = [prefix];
  let offset = prefix.length;
  const entries: { ref: PDFRef; offset: number }[] = [];
  let signatureOffset = -1;

  for (const { ref, body } of changed.values()) {
    const chunk = Buffer.from(serializeObject(ref, body), ASCII);

    if (ref === signatureRef) signatureOffset = offset;

    entries.push({ ref, offset });
    parts.push(chunk);
    offset += chunk.length;
  }

  const trailerEntries = [
    `/Size ${context.largestObjectNumber + 1}`,
    `/Root ${(trailer.Root as PDFRef).toString()}`,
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

  return { output: Buffer.concat(parts), signatureOffset };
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
  const { context } = document;

  if (context.trailerInfo.Encrypt) {
    throw new Error('Encrypted PDFs cannot be signed');
  }

  const changed: ChangedObjects = new Map();
  const signatureRef = context.nextRef();
  const widgetRef = context.nextRef();
  const widget = context.obj({
    Type: 'Annot',
    Subtype: 'Widget',
    FT: 'Sig',
    Rect: [0, 0, 0, 0],
    F: 132,
    T: PDFHexString.fromText(info.fieldName),
    V: signatureRef,
    P: document.getPage(0).ref,
  });

  changed.set(signatureRef.objectNumber, { ref: signatureRef, body: signatureDictionary(info, contentsBytes) });
  changed.set(widgetRef.objectNumber, { ref: widgetRef, body: widget.toString() });
  addToPage(document, widgetRef, changed);
  addToForm(document, widgetRef, changed);

  const { output, signatureOffset } = appendObjects(base, document, changed, signatureRef, previousXref);

  return await fillSignature(output, signatureOffset, signer, contentsBytes);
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
