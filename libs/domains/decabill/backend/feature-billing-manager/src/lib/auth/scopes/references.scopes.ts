export const REFERENCES_SCOPES = [
  // Customer references ("your reference": purchase order, contract, project, buyer reference) and their documents
  // (signed purchase orders); write: register / change own references and upload documents; admin: every customer's
  'references:read',
  'references:write',
  'references:admin',
] as const;
