import { setTimeout as wait } from 'node:timers/promises';

import { assertAllowed } from './address.mjs';

// A code may consist of letters only, but it always has its own line
const CODE = /^\s*([A-Z0-9]{6})\s*$/m;

function decode(body, encoding = '') {
  if (/base64/i.test(encoding))
    return Buffer.from(body, 'base64').toString('utf8');
  if (!/quoted-printable/i.test(encoding)) return body;

  const bytes = body
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-F]{2})/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16)),
    );

  return Buffer.from(bytes, 'latin1').toString('utf8');
}

/** Text of a message, without the HTML version if there is a plain one. */
export function textOf(message) {
  const parts = message.MIME?.Parts ?? [];
  const typeOf = (part) => part.Headers?.['Content-Type']?.[0] ?? '';
  const part =
    parts.find((entry) => typeOf(entry).startsWith('text/plain')) ??
    parts[0] ??
    message.Content;

  return decode(part.Body, part.Headers?.['Content-Transfer-Encoding']?.[0]);
}

export function findCode(text) {
  return CODE.exec(text)?.[1] ?? null;
}

/** The mail catcher of the local stack. Nothing leaves the computer. */
export class Mailbox {
  constructor(address, request = fetch) {
    this.address = assertAllowed(address);
    this.request = request;
  }

  async messagesTo(email) {
    const response = await this.request(
      `${this.address}/api/v2/search?kind=to&query=${encodeURIComponent(email)}`,
    );

    if (!response.ok)
      throw new Error(`The mail catcher answers ${response.status}`);

    return (await response.json()).items;
  }

  /** Waits for a code that was sent after `since`, so that an older one is never used. */
  async waitForCode(email, since, { timeoutMs = 30_000, everyMs = 500 } = {}) {
    const deadline = Date.now() + timeoutMs;

    do {
      for (const message of await this.messagesTo(email)) {
        const code =
          Date.parse(message.Created) >= since
            ? findCode(textOf(message))
            : null;

        if (code) return code;
      }

      await wait(everyMs);
    } while (Date.now() < deadline);

    throw new Error(`No email with a code arrived for ${email}`);
  }
}
