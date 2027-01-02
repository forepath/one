export const LETTERS_SCOPES = [
  // Physical letters through the postal provider (costs money): required in addition to invoices:admin / offers:admin
  // for the send-letter actions
  'letters:admin',
] as const;
