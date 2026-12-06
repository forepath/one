/**
 * Reads at most `maxBytes` of a fetch `Response` body as UTF-8 text and cancels the rest of the stream, so a hostile
 * or broken peer cannot make the process buffer an unbounded body. Returns the (possibly truncated) text and whether
 * it was truncated.
 */
export async function readResponseTextWithLimit(
  response: { body: ReadableStream<Uint8Array> | null },
  maxBytes: number,
): Promise<{ text: string; truncated: boolean }> {
  if (!response.body) {
    return { text: '', truncated: false };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  let truncated = false;

  try {
    while (received < maxBytes) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      const remaining = maxBytes - received;

      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        received += remaining;
        truncated = true;
        break;
      }

      chunks.push(value);
      received += value.byteLength;
    }

    if (!truncated && received >= maxBytes) {
      const next = await reader.read();

      truncated = !next.done;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  return { text: Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8'), truncated };
}
