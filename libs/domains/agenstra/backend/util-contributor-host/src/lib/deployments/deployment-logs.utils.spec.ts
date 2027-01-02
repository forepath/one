import { joinDeploymentJobLogs, readDeploymentTextTail, tailDeploymentText } from './deployment-logs.utils';

describe('deployment-logs.utils', () => {
  it('reads only the tail of a streamed body', async () => {
    const chunks = ['aaaa', 'bbbb', 'cccc'];
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const c of chunks) {
          controller.enqueue(new TextEncoder().encode(c));
        }

        controller.close();
      },
    });

    await expect(readDeploymentTextTail(new Response(stream), 6)).resolves.toEqual({ text: 'bbcccc', truncated: true });
    await expect(readDeploymentTextTail(new Response('short'), 100)).resolves.toEqual({
      text: 'short',
      truncated: false,
    });
  });

  it('tails strings and joins job logs', () => {
    expect(tailDeploymentText('abcdef', 3)).toEqual({ text: 'def', truncated: true });
    expect(tailDeploymentText('é'.repeat(3), 3).text).toBe('é');
    expect(
      joinDeploymentJobLogs(
        [
          { name: 'a', logs: 'one', truncated: false },
          { name: 'b', logs: 'two', truncated: false },
        ],
        1000,
      ),
    ).toEqual({ logs: '===== a =====\none\n\n===== b =====\ntwo', truncated: false });
  });
});
