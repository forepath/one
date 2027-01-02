import { DocumentFieldType } from '@decabill/documents-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Injectable } from '@nestjs/common';
import * as fontkitModule from '@pdf-lib/fontkit';
import { PDFDocument, type PDFImage } from 'pdf-lib';

import type { StampField, StampSignature } from '../../types/document-stamps.types';
import { readDocumentStampFont } from '../../utils/document-templates.utils';
import {
  copyDocumentInfo,
  drawCheck,
  drawImageFit,
  drawSignature,
  drawTextFit,
  pageOf,
  stripSignatureFields,
  toBox,
} from '../../utils/rendering/pdf-stamp.utils';

/** `@pdf-lib/fontkit` is a UMD bundle: default export with interop, the module itself without. */
const fontkit = ((fontkitModule as unknown as { default?: unknown }).default ?? fontkitModule) as Parameters<
  PDFDocument['registerFontkit']
>[0];

/**
 * Prints the signatures and field values into the content PDF: signature and initials images in their areas, a
 * stamp under every signature (signer, date and time with time zone, location, signature id, key), text values and
 * checkbox marks. The content's own seal is removed (the final file gets new signatures); everything else stays.
 */
@Injectable()
export class DocumentStampService {
  async stamp(input: {
    contentPdf: Buffer;
    language: OutputLanguage;
    fields: StampField[];
    signatures: StampSignature[];
  }): Promise<Buffer> {
    const source = await PDFDocument.load(input.contentPdf, { updateMetadata: false });

    stripSignatureFields(source);

    // Fresh document with the content pages only: drops the old seal dictionaries and earlier revisions.
    const document = await PDFDocument.create({ updateMetadata: false });
    const pages = await document.copyPages(source, source.getPageIndices());

    pages.forEach((page) => document.addPage(page));
    copyDocumentInfo(source, document);
    document.registerFontkit(fontkit);

    const font = await document.embedFont(readDocumentStampFont(), { subset: true });
    const byRole = new Map(input.signatures.map((signature) => [signature.roleKey, signature]));
    const images = new Map<Buffer, PDFImage>();
    const embed = async (bytes: Buffer): Promise<PDFImage> => {
      let image = images.get(bytes);

      if (!image) {
        image = await document.embedPng(bytes);
        images.set(bytes, image);
      }

      return image;
    };

    for (const field of input.fields) {
      const signature = byRole.get(field.roleKey);

      for (const area of field.areas) {
        const page = pageOf(document, area.page);

        if (!page) {
          continue;
        }

        const box = toBox(page, area);

        switch (field.type) {
          case DocumentFieldType.SIGNATURE:
            if (signature) {
              await drawSignature(page, box, font, signature, input.language, embed);
            }

            break;

          case DocumentFieldType.INITIALS: {
            const bytes = signature?.initialsImage ?? signature?.signatureImage;

            if (bytes) {
              drawImageFit(page, await embed(bytes), box);
            }

            break;
          }

          case DocumentFieldType.CHECKBOX:
            if (field.value === 'true') {
              drawCheck(page, box);
            }

            break;

          default:
            if (field.value?.trim()) {
              drawTextFit(page, font, field.value.trim(), box);
            }
        }
      }
    }

    return Buffer.from(await document.save({ useObjectStreams: false, addDefaultPage: false }));
  }
}
