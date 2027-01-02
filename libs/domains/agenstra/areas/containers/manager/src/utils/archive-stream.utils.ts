/** Reads a whole archive, but never more than `maxBytes`. */
export function readStreamWithLimit(stream: NodeJS.ReadableStream, maxBytes: number): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    const fail = (error: Error): void => {
      if (!settled) {
        settled = true;
        (stream as NodeJS.ReadableStream & { destroy?: () => void }).destroy?.();
        reject(error);
      }
    };

    stream.on('data', (chunk: Buffer | string) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);

      total += buffer.length;

      if (total > maxBytes) {
        fail(new Error(`Archive exceeds ${maxBytes} bytes`));

        return;
      }

      chunks.push(buffer);
    });
    stream.on('error', (error: Error) => fail(error));
    stream.on('end', () => {
      if (!settled) {
        settled = true;
        resolve(Buffer.concat(chunks));
      }
    });
  });
}
