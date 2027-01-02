/** Scan of a signed document with what was read from it. */
export interface PaperSignaturePayload {
  scan: File;
  /** PNG data URL cropped from the scan. */
  signatureImage: string;
  initialsImage?: string | null;
  confirmationToken?: string | null;
  fields?: Record<string, string | boolean>;
  location?: string | null;
  timeZone: string;
  consent?: boolean;
}

export type PaperCropKind = 'signature' | 'initials';

/** Crop box on a scan page (normalized 0..1 of the page, `page` 1-based). */
export interface PaperCropBox {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Result of the capture: the scan and the signature (and initials) cropped from it. */
export interface PaperSignatureCapture {
  scan: File;
  signatureImage: string;
  initialsImage: string | null;
}
