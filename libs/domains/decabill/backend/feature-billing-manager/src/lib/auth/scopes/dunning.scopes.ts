export const DUNNING_SCOPES = [
  // Dunning (admin-only): levels, cases and proposals, issue / send / mark notices, pause, waive charges, exclude
  // customers. Sending a notice as a letter additionally needs letters:admin.
  'dunning:admin',
  // Collection handover (admin-only; transfers debtor data to an agency): hand over, payouts, close, case files
  'collection:admin',
] as const;
