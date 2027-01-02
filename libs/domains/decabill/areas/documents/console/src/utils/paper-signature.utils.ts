import type { PaperSignaturePayload } from '../types/paper-signature.types';

/** PNG data URL (or bare base64) as a Blob for multipart uploads. */
export function pngDataUrlToBlob(dataUrl: string): Blob {
  const base64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return new Blob([bytes], { type: 'image/png' });
}

/** Multipart body of a paper signature (`scan`, `signature`, `initials?` files plus text parts). */
export function paperSignatureFormData(payload: PaperSignaturePayload): FormData {
  const body = new FormData();

  body.append('scan', payload.scan, payload.scan.name);
  body.append('signature', pngDataUrlToBlob(payload.signatureImage), 'signature.png');

  if (payload.initialsImage) {
    body.append('initials', pngDataUrlToBlob(payload.initialsImage), 'initials.png');
  }

  if (payload.confirmationToken) {
    body.append('confirmationToken', payload.confirmationToken);
  }

  if (payload.fields && Object.keys(payload.fields).length > 0) {
    body.append('fields', JSON.stringify(payload.fields));
  }

  if (payload.location?.trim()) {
    body.append('location', payload.location.trim());
  }

  body.append('timeZone', payload.timeZone);

  if (payload.consent !== undefined) {
    body.append('consent', String(payload.consent));
  }

  return body;
}
