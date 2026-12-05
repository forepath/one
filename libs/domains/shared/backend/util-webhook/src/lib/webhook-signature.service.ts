import { createHmac, timingSafeEqual } from 'crypto';

export interface WebhookSignatureParts {
  timestamp: number;
  /** First `v1` signature of the header. */
  signature: string;
  /** Every `v1` signature of the header (several while a signing-secret rotation overlap is active). */
  signatures: string[];
}

function hmacHex(secret: string, timestamp: number, payload: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${payload}`, 'utf8').digest('hex');
}

/**
 * `Forepath-Signature` header: `t=<unix seconds>,v1=<hex hmac-sha256(secret, "<t>.<body>")>`. During a signing-secret
 * rotation the header carries one `v1` per active secret (newest first), so receivers can switch secrets at any time
 * within the overlap window (the same scheme Stripe uses).
 */
export class WebhookSignatureService {
  sign(payload: string, secret: string, timestamp = Math.floor(Date.now() / 1000)): string {
    return this.signWithSecrets(payload, [secret], timestamp);
  }

  /** Signs with every given secret (duplicates and empty values are skipped); the first secret is the current one. */
  signWithSecrets(payload: string, secrets: string[], timestamp = Math.floor(Date.now() / 1000)): string {
    const unique = [...new Set(secrets.filter((secret) => typeof secret === 'string' && secret.length > 0))];

    if (unique.length === 0) {
      throw new Error('At least one webhook signing secret is required');
    }

    return [`t=${timestamp}`, ...unique.map((secret) => `v1=${hmacHex(secret, timestamp, payload)}`)].join(',');
  }

  parse(header: string): WebhookSignatureParts | null {
    const parts = header.split(',').map((part) => part.trim());
    let timestamp: number | undefined;
    const signatures: string[] = [];

    for (const part of parts) {
      const [key, value] = part.split('=');

      if (key === 't') {
        timestamp = Number.parseInt(value ?? '', 10);
      }

      if (key === 'v1' && value) {
        signatures.push(value);
      }
    }

    if (!timestamp || signatures.length === 0) {
      return null;
    }

    return { timestamp, signature: signatures[0], signatures };
  }

  /** `true` when any `v1` signature of the header matches `secret` and the timestamp is within the tolerance. */
  verify(payload: string, secret: string, header: string, toleranceSeconds = 300): boolean {
    const parsed = this.parse(header);

    if (!parsed) {
      return false;
    }

    const now = Math.floor(Date.now() / 1000);

    if (Math.abs(now - parsed.timestamp) > toleranceSeconds) {
      return false;
    }

    const expected = Buffer.from(hmacHex(secret, parsed.timestamp, payload), 'utf8');

    return parsed.signatures.some((candidate) => {
      const actual = Buffer.from(candidate, 'utf8');

      return actual.length === expected.length && timingSafeEqual(actual, expected);
    });
  }
}
