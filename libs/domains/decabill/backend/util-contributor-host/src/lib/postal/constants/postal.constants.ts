/**
 * Lifecycle of a letter handed to a postal provider, normalized across providers:
 *
 * - `submitted`       — accepted by the provider (validated, printed and posted asynchronously)
 * - `action_required` — the provider could not process it (e.g. address not recognized); the document counts as unsent
 * - `sent`            — handed over to the postal service
 * - `delivered`       — delivery confirmed (only some delivery products report it)
 * - `undeliverable`   — returned / could not be delivered
 * - `cancelled`       — cancelled at the provider
 */
export const PostalLetterStatus = {
  SUBMITTED: 'submitted',
  ACTION_REQUIRED: 'action_required',
  SENT: 'sent',
  DELIVERED: 'delivered',
  UNDELIVERABLE: 'undeliverable',
  CANCELLED: 'cancelled',
} as const;

export type PostalLetterStatus = (typeof PostalLetterStatus)[keyof typeof PostalLetterStatus];

/** Upper bound for a provider's reason text stored on a letter (provider messages are short; never trusted as HTML). */
export const POSTAL_LETTER_REASON_MAX_LENGTH = 500;

/** Where the recipient address sits on the first page: `left` (DIN 5008, EU) or `right` (Swiss window envelopes). */
export const POSTAL_ADDRESS_POSITIONS = ['left', 'right'] as const;

export type PostalAddressPosition = (typeof POSTAL_ADDRESS_POSITIONS)[number];
