export const CLOUD_ACCOUNTS_SCOPES = [
  // Customer cloud accounts (own provider credentials for "bring your own cloud" plans): read: own accounts and the
  // account choices of orders; write: add / change / verify / delete own accounts (credentials are write-only);
  // admin: every customer's accounts (read, verify, deactivate; never the credentials)
  'cloud_accounts:read',
  'cloud_accounts:write',
  'cloud_accounts:admin',
] as const;
