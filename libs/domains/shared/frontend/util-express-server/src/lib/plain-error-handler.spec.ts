import type { NextFunction, Request, Response } from 'express';

import { createPlainTextErrorHandler, isValidHostHeader } from './plain-error-handler';

function mockRes(headersSent = false) {
  const state: { status?: number; type?: string; body?: string; ended: boolean } = { ended: false };
  const res = {
    headersSent,
    status(code: number) {
      state.status = code;

      return res;
    },
    type(value: string) {
      state.type = value;

      return res;
    },
    send(body: string) {
      state.body = body;

      return res;
    },
    end() {
      state.ended = true;

      return res;
    },
  };

  return { res: res as unknown as Response, state };
}

describe('isValidHostHeader', () => {
  it('accepts DNS names, IPv4 and bracketed IPv6 with optional port', () => {
    expect(isValidHostHeader('console.example.com')).toBe(true);
    expect(isValidHostHeader('localhost:4100')).toBe(true);
    expect(isValidHostHeader('127.0.0.1:4200')).toBe(true);
    expect(isValidHostHeader('[::1]:4100')).toBe(true);
    expect(isValidHostHeader('host.docker.internal')).toBe(true);
  });

  it('rejects missing and malformed hosts', () => {
    expect(isValidHostHeader(undefined)).toBe(false);
    expect(isValidHostHeader('')).toBe(false);
    expect(isValidHostHeader('exa mple.com')).toBe(false);
    expect(isValidHostHeader('example.com:port')).toBe(false);
    expect(isValidHostHeader('evil.com/path')).toBe(false);
    expect(isValidHostHeader('a@b.com')).toBe(false);
    expect(isValidHostHeader('[::1')).toBe(false);
    expect(isValidHostHeader('x'.repeat(300))).toBe(false);
  });
});

describe('createPlainTextErrorHandler', () => {
  const next = jest.fn() as unknown as NextFunction;
  const req = {} as Request;

  it('answers 500 as plain text without a stack trace', () => {
    const logger = { error: jest.fn(), warn: jest.fn() };
    const { res, state } = mockRes();
    const error = new Error('Invalid URL');

    createPlainTextErrorHandler(logger)(error, req, res, next);

    expect(state.status).toBe(500);
    expect(state.type).toBe('text/plain');
    expect(state.body).toBe('Internal Server Error');
    expect(state.body).not.toContain('Invalid URL');
    expect(logger.error).toHaveBeenCalledWith('Request failed:', error);
  });

  it('keeps client error statuses (for example malformed URI 400) with their reason phrase', () => {
    const logger = { error: jest.fn(), warn: jest.fn() };
    const { res, state } = mockRes();

    createPlainTextErrorHandler(logger)(Object.assign(new URIError('URI malformed'), { status: 400 }), req, res, next);

    expect(state.status).toBe(400);
    expect(state.body).toBe('Bad Request');
    expect(logger.warn).toHaveBeenCalledWith('Request rejected (400): URI malformed');
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('ends the response when headers were already sent', () => {
    const logger = { error: jest.fn(), warn: jest.fn() };
    const { res, state } = mockRes(true);

    createPlainTextErrorHandler(logger)('boom', req, res, next);

    expect(state.ended).toBe(true);
    expect(state.status).toBeUndefined();
  });
});
