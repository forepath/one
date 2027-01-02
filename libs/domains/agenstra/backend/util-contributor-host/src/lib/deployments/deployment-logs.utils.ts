import { readResponseText } from './deployment-response.utils';

/** Keeps the last `maxBytes` bytes of a UTF-8 string. */
export function tailDeploymentText(text: string, maxBytes: number): { text: string; truncated: boolean } {
  const buf = Buffer.from(text ?? '', 'utf8');

  if (buf.length <= maxBytes) {
    return { text: text ?? '', truncated: false };
  }

  return { text: decodeTail(buf.subarray(buf.length - Math.max(0, maxBytes))), truncated: true };
}

/**
 * Reads a response body as text keeping only the last `maxBytes` bytes (streamed, memory bounded by roughly
 * `maxBytes` plus one chunk).
 */
export async function readDeploymentTextTail(
  res: Response,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean }> {
  const limit = Math.max(0, maxBytes);
  const body = res.body as ReadableStream<Uint8Array> | null | undefined;

  if (!body || typeof body.getReader !== 'function') {
    return tailDeploymentText(await readResponseText(res), limit);
  }

  const reader = body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  let truncated = false;

  for (;;) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    if (!value || value.length === 0) {
      continue;
    }

    chunks.push(Buffer.from(value));
    total += value.length;

    while (chunks.length > 1 && total - chunks[0].length >= limit) {
      total -= chunks[0].length;
      chunks.shift();
      truncated = true;
    }
  }

  let buf = Buffer.concat(chunks);

  if (buf.length > limit) {
    buf = buf.subarray(buf.length - limit);
    truncated = true;
  }

  return { text: truncated ? decodeTail(buf) : buf.toString('utf8'), truncated };
}

/** Decodes a byte tail, dropping a partial UTF-8 sequence at the start. */
function decodeTail(buf: Buffer): string {
  let start = 0;

  // Skip UTF-8 continuation bytes (10xxxxxx) left over from a cut multi-byte character.
  while (start < buf.length && start < 4 && (buf[start] & 0xc0) === 0x80) {
    start++;
  }

  return buf.subarray(start).toString('utf8');
}

/** Joins per-job logs into one capped run log (tail). */
export function joinDeploymentJobLogs(
  parts: Array<{ name: string; logs: string; truncated: boolean }>,
  maxBytes: number,
): { logs: string; truncated: boolean } {
  const joined = parts.map((p) => `===== ${p.name} =====\n${p.logs}`).join('\n\n');
  const tail = tailDeploymentText(joined, maxBytes);

  return { logs: tail.text, truncated: tail.truncated || parts.some((p) => p.truncated) };
}
