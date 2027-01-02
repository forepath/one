export const DOCUMENTS_SCOPES = [
  // Documents and e-signatures: read: own documents (signer, copy recipient, shared or linked); write: sign / decline
  // own documents; admin: create, send and void documents, templates, building blocks and signing keys
  'documents:read',
  'documents:write',
  'documents:admin',
] as const;
