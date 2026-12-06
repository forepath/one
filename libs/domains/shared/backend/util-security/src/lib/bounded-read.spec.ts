import { readResponseTextWithLimit } from './bounded-read';

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let index = 0;

  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index < chunks.length) {
        controller.enqueue(encoder.encode(chunks[index++]));
      } else {
        controller.close();
      }
    },
  });
}

describe('readResponseTextWithLimit', () => {
  it('returns the whole body when it fits', async () => {
    await expect(readResponseTextWithLimit({ body: streamOf(['hello ', 'world']) }, 100)).resolves.toEqual({
      text: 'hello world',
      truncated: false,
    });
  });

  it('truncates at the byte limit and cancels the rest', async () => {
    const result = await readResponseTextWithLimit({ body: streamOf(['abcdef', 'ghij', 'klm']) }, 8);

    expect(result).toEqual({ text: 'abcdefgh', truncated: true });
  });

  it('reports truncation when the body is exactly at the limit but continues', async () => {
    await expect(readResponseTextWithLimit({ body: streamOf(['abcd', 'e']) }, 4)).resolves.toEqual({
      text: 'abcd',
      truncated: true,
    });
  });

  it('does not report truncation for a body of exactly the limit', async () => {
    await expect(readResponseTextWithLimit({ body: streamOf(['abcd']) }, 4)).resolves.toEqual({
      text: 'abcd',
      truncated: false,
    });
  });

  it('handles a missing body', async () => {
    await expect(readResponseTextWithLimit({ body: null }, 10)).resolves.toEqual({ text: '', truncated: false });
  });
});
