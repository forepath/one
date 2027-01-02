export type ProfileAccountAction =
  | 'lock'
  | 'unlock'
  | 'revoke-sessions'
  | 'reset-totp'
  | 'reset-webauthn'
  | 'confirm-email'
  | 'change-role'
  | 'delete-account';
