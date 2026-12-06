import type { Response } from 'express';

import { OpenAiSseWriter } from './openai-compatible-sse';

function mockResponse() {
  const headers: Record<string, string> = {};
  const res = {
    headersSent: false,
    writableEnded: false,
    destroyed: false,
    status: jest.fn(),
    setHeader: jest.fn((name: string, value: string) => {
      headers[name.toLowerCase()] = value;
    }),
    flushHeaders: jest.fn(() => {
      res.headersSent = true;
    }),
    write: jest.fn(),
    end: jest.fn(() => {
      res.writableEnded = true;
    }),
  };

  return { res, headers };
}

describe('OpenAiSseWriter', () => {
  it('keeps the event-stream content type and nosniff even when callers pass a content type', () => {
    const { res, headers } = mockResponse();
    const sse = new OpenAiSseWriter(res as unknown as Response);

    sse.start({ 'Content-Type': 'text/html', 'X-Chat-Id': 'chat-1' });
    sse.end();

    expect(headers['content-type']).toBe('text/event-stream; charset=utf-8');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-chat-id']).toBe('chat-1');
  });

  it('writes frames only after start', () => {
    const { res } = mockResponse();
    const sse = new OpenAiSseWriter(res as unknown as Response);

    sse.send({ a: 1 });
    expect(res.write).not.toHaveBeenCalled();

    sse.start();
    sse.send({ a: 1 }, 'evt');
    sse.send('[DONE]');
    sse.end();

    expect(res.write).toHaveBeenNthCalledWith(1, 'event: evt\ndata: {"a":1}\n\n');
    expect(res.write).toHaveBeenNthCalledWith(2, 'data: [DONE]\n\n');
  });

  it('does not write after the response ended', () => {
    const { res } = mockResponse();
    const sse = new OpenAiSseWriter(res as unknown as Response);

    sse.start();
    sse.end();
    sse.send('[DONE]');

    expect(res.write).not.toHaveBeenCalled();
    expect(res.end).toHaveBeenCalledTimes(1);
  });
});
