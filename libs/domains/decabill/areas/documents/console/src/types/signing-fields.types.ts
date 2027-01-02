/** Values the signer enters for the own fields (signature images are party-wide, not per field). */
export interface SigningFieldValues {
  /** Text / name values by field key. */
  text: Record<string, string>;
  /** Checkbox states by field key. */
  checked: Record<string, boolean>;
  signatureImage: string | null;
  initialsImage: string | null;
  location: string;
}

/** Signing step that needs the signer's confirmation first. */
export type DocumentSigningAction = 'sign' | 'decline' | 'paper';

export type SignaturePadMode = 'draw' | 'type' | 'upload';
