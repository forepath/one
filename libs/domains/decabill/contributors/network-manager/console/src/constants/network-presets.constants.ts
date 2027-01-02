export const NETWORK_IPS_PROTECTION_KEYS = [
  'sshd',
  'recidive',
  'postfix',
  'dovecot',
  'exim',
  'nginx-auth',
  'nginx-scan',
  'apache-auth',
  'apache-scan',
  'vsftpd',
  'proftpd',
  'pure-ftpd',
] as const;

/** Same limits as the API. */
export const MAX_IPS_ALLOWLIST = 100;
export const MAX_PRESET_RULES = 100;
