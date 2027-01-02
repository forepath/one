import { createHmac } from 'node:crypto';
import { domainToASCII } from 'node:url';

import { deriveKey } from '@shared/backend/util-crypto';

/**
 * Mailbox an address most likely reaches, only for counting: `name+anything@host` counts as `name@host`, and Gmail
 * ignores dots and has two domains.
 */
export function mailboxOf(email: string): string {
  const [rawLocal = '', rawHost = ''] = email.trim().split('@');
  const host = domainToASCII(rawHost).replace(/\.$/, '').toLowerCase();
  const isGmail = host === 'gmail.com' || host === 'googlemail.com';
  const local =
    rawLocal
      .normalize('NFKC')
      .replace(/\p{Default_Ignorable_Code_Point}/gu, '')
      .toLowerCase()
      .split('+')[0] ?? '';

  return isGmail ? `${local.replaceAll('.', '')}@gmail.com` : `${local}@${host}`;
}

/** Identifies a mailbox in the counters of a tenant, without the address itself. */
export function hashMailbox(tenantId: string, email: string): string {
  return createHmac('sha256', deriveKey('alert-code'))
    .update(`${tenantId}\n${mailboxOf(email)}`)
    .digest('hex');
}
